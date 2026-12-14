import { z } from "zod";
import { requireStudioScope } from "@/lib/auth";
import { readOwnedEdit, retryEdit } from "@/lib/data/studio/edits";
import { GenerationLimitError, readAttempt, readEditAttempt, readOwnedGeneration, readOwnedVariations, retryVariation } from "@/lib/data/studio/generations";
import { readStudioAccess } from "@/lib/entitlements";
import { scheduleQueuedGenerations } from "@/lib/jobs/schedule";
import { studioGenerationLimit, studioResponse, unavailableStudioBilling } from "@/lib/studio/request";
import { matchesStudioContext } from "@/lib/studio/scope";

export async function POST(request: Request, { params }: { params: Promise<{ generationId: string }> }) {
  const scope = await requireStudioScope();
  const id = z.uuid().safeParse((await params).generationId);
  if (process.env.NODE_ENV !== "development" || !id.success || !matchesStudioContext(request, scope)) return studioResponse(null, 404);
  const access = await readStudioAccess(scope);
  if (!access) return unavailableStudioBilling();
  try {
    const job = await readOwnedGeneration(access.scope, id.data);
    if (!job) return studioResponse(null, 404);
    if (readEditAttempt(job)) {
      const retry = await retryEdit(access.scope, job, access.monthlyGenerations);
      if (retry.status === "missing") return studioResponse(null, 404);
      if (retry.status === "active") return studioResponse({ error: "This action is already running on this version." }, 409);
      if (retry.status === "conflict") return studioResponse({ error: "Only failed edits can be retried." }, 409);
      const edit = await readOwnedEdit(access.scope, retry.messageId);
      if (!edit) throw new Error("Retried edit could not be read.");
      scheduleQueuedGenerations(edit.jobs);
      return studioResponse(edit.edit, 200);
    }
    if ((readAttempt(job)?.slot ?? 0) > access.variationsPerRequest && !access.generationBlocked) {
      return studioResponse({ error: "Your plan allows two variations per request." }, 403);
    }
    const retry = await retryVariation(access.scope, job, access.monthlyGenerations);
    if (retry.status === "missing") return studioResponse(null, 404);
    if (retry.status === "conflict") return studioResponse({ error: "Only failed variations can be retried." }, 409);
    const result = await readOwnedVariations(access.scope, retry.messageId);
    if (!result) throw new Error("Retried variation could not be read.");
    scheduleQueuedGenerations(result.jobs);
    return studioResponse(result.variations, 200);
  } catch (error) {
    if (error instanceof GenerationLimitError) return studioGenerationLimit(access.generationBlocked);
    console.error("Studio retry failed", { errorType: error instanceof Error ? error.name : "unknown" });
    return studioResponse({ error: "Couldn’t retry this variation. Try again." }, 500);
  }
}
