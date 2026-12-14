import { z } from "zod";
import { requireStudioScope } from "@/lib/auth";
import { readOwnedEdit, retryEdit } from "@/lib/data/studio/edits";
import { GenerationLimitError, readEditAttempt, readOwnedGeneration, readOwnedVariations, retryVariation } from "@/lib/data/studio/generations";
import { generationLimit } from "@/lib/entitlements";
import { scheduleQueuedGenerations } from "@/lib/jobs/schedule";
import { studioResponse } from "@/lib/studio/request";
import { matchesStudioContext } from "@/lib/studio/scope";

export async function POST(request: Request, { params }: { params: Promise<{ generationId: string }> }) {
  const scope = await requireStudioScope();
  const id = z.uuid().safeParse((await params).generationId);
  if (process.env.NODE_ENV !== "development" || !id.success || !matchesStudioContext(request, scope)) return studioResponse(null, 404);
  try {
    const job = await readOwnedGeneration(scope, id.data);
    if (!job) return studioResponse(null, 404);
    if (readEditAttempt(job)) {
      const retry = await retryEdit(scope, job, await generationLimit());
      if (retry.status === "missing") return studioResponse(null, 404);
      if (retry.status === "active") return studioResponse({ error: "This action is already running on this version." }, 409);
      if (retry.status === "conflict") return studioResponse({ error: "Only failed edits can be retried." }, 409);
      const edit = await readOwnedEdit(scope, retry.messageId);
      if (!edit) throw new Error("Retried edit could not be read.");
      scheduleQueuedGenerations(edit.jobs);
      return studioResponse(edit.edit, 200);
    }
    const retry = await retryVariation(scope, job, await generationLimit());
    if (retry.status === "missing") return studioResponse(null, 404);
    if (retry.status === "conflict") return studioResponse({ error: "Only failed variations can be retried." }, 409);
    const result = await readOwnedVariations(scope, retry.messageId);
    if (!result) throw new Error("Retried variation could not be read.");
    scheduleQueuedGenerations(result.jobs);
    return studioResponse(result.variations, 200);
  } catch (error) {
    if (error instanceof GenerationLimitError) {
      return studioResponse({ error: "You’ve reached your monthly generation limit." }, 429);
    }
    console.error("Studio retry failed", { errorType: error instanceof Error ? error.name : "unknown" });
    return studioResponse({ error: "Couldn’t retry this variation. Try again." }, 500);
  }
}
