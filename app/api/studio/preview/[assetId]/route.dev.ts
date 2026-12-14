import { z } from "zod";
import { requireStudioScope } from "@/lib/auth";
import { GenerationLimitError } from "@/lib/data/studio/generations";
import { fillSnapshot, readFillJob, readPreviewSource, reserveFill, saveHeadline } from "@/lib/data/studio/preview";
import { generationLimit } from "@/lib/entitlements";
import { scheduleGenerationRecovery, scheduleQueuedGenerations } from "@/lib/jobs/schedule";
import { fillRequest, headlineChange, isLandscape, maxHeadlineLength } from "@/lib/studio/preview";
import { readStudioPayload, studioResponse } from "@/lib/studio/request";
import { studioContextHeader, studioContextKey, type StudioScope } from "@/lib/studio/scope";

type PreviewRoute = { params: Promise<{ assetId: string }> };

async function previewId(request: Request, route: PreviewRoute, scope: StudioScope) {
  if (process.env.NODE_ENV !== "development" || request.headers.get(studioContextHeader) !== studioContextKey(scope)) return undefined;
  return z.uuid().safeParse((await route.params).assetId).data;
}

export async function GET(request: Request, route: PreviewRoute) {
  const scope = await requireStudioScope();
  const id = await previewId(request, route, scope);
  if (!id) return studioResponse(null, 404);
  const source = await readPreviewSource(scope, id);
  if (!source) return studioResponse(null, 404);
  const job = await readFillJob(source.chat.id, id);
  if (job) scheduleGenerationRecovery([job]);
  const { headline, width, height } = source.asset;
  return studioResponse({ headline, width, height, fill: fillSnapshot(job, isLandscape(source.asset)) }, 200);
}

export async function PATCH(request: Request, route: PreviewRoute) {
  const scope = await requireStudioScope();
  const id = await previewId(request, route, scope);
  if (!id) return studioResponse(null, 404);
  const change = headlineChange.safeParse(await readStudioPayload(request));
  if (!change.success) return studioResponse({ error: `Enter a headline of up to ${maxHeadlineLength} characters on one line.` }, 400);
  const headline = change.data.headline || null;
  try {
    if (!await saveHeadline(scope, id, headline)) return studioResponse(null, 404);
    return studioResponse({ headline }, 200);
  } catch (error) {
    console.error("Studio headline save failed", { errorType: error instanceof Error ? error.name : "unknown" });
    return studioResponse({ error: "Couldn’t save the headline. Try again." }, 500);
  }
}

export async function POST(request: Request, route: PreviewRoute) {
  const scope = await requireStudioScope();
  const id = await previewId(request, route, scope);
  if (!id) return studioResponse(null, 404);
  const submission = fillRequest.safeParse(await readStudioPayload(request));
  if (!submission.success) return studioResponse({ error: "Select an ad and try extending it again." }, 400);
  try {
    const result = await reserveFill(scope, id, submission.data, await generationLimit());
    if (result.status === "missing") return studioResponse(null, 404);
    if (result.status === "conflict") return studioResponse({ error: "The landscape request changed. Refresh the preview." }, 409);
    if (result.job) scheduleQueuedGenerations([result.job]);
    return studioResponse(fillSnapshot(result.job, result.job === null), 200);
  } catch (error) {
    if (error instanceof GenerationLimitError) return studioResponse({ error: "You’ve reached your monthly generation limit." }, 429);
    console.error("Studio landscape request failed", { errorType: error instanceof Error ? error.name : "unknown" });
    return studioResponse({ error: "Couldn’t request the landscape image. Try again." }, 500);
  }
}
