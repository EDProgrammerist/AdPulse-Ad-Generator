import { z } from "zod";
import { requireUserId } from "@/lib/auth";
import { GenerationLimitError, readOwnedVariations, retryVariation } from "@/lib/data/studio/generations";
import { generationLimit } from "@/lib/entitlements";
import { scheduleVariations } from "@/lib/jobs/schedule";
import { studioResponse } from "@/lib/studio/request";

export async function POST(_request: Request, { params }: { params: Promise<{ generationId: string }> }) {
  const userId = await requireUserId();
  const id = z.uuid().safeParse((await params).generationId);
  if (process.env.NODE_ENV !== "development" || !id.success) return studioResponse(null, 404);
  try {
    const retry = await retryVariation(userId, id.data, await generationLimit());
    if (retry.status === "missing") return studioResponse(null, 404);
    if (retry.status === "conflict") return studioResponse({ error: "Only failed variations can be retried." }, 409);
    const result = await readOwnedVariations(userId, retry.messageId);
    if (!result) throw new Error("Retried variation could not be read.");
    scheduleVariations(userId, result.variations);
    return studioResponse(result.variations, 200);
  } catch (error) {
    if (error instanceof GenerationLimitError) {
      return studioResponse({ error: "You’ve reached your monthly generation limit." }, 429);
    }
    console.error("Studio retry failed", { errorType: error instanceof Error ? error.name : "unknown" });
    return studioResponse({ error: "Couldn’t retry this variation. Try again." }, 500);
  }
}
