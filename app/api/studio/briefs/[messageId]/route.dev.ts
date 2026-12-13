import { z } from "zod";
import { requireUserId } from "@/lib/auth";
import { readOwnedVariations } from "@/lib/data/studio/generations";
import { scheduleGenerationRecovery } from "@/lib/jobs/schedule";
import { studioResponse } from "@/lib/studio/request";

export async function GET(_request: Request, { params }: { params: Promise<{ messageId: string }> }) {
  const userId = await requireUserId();
  const id = z.uuid().safeParse((await params).messageId);
  if (process.env.NODE_ENV !== "development" || !id.success) return studioResponse(null, 404);
  const result = await readOwnedVariations(userId, id.data);
  if (!result) return studioResponse(null, 404);
  scheduleGenerationRecovery(result.jobs);
  return studioResponse(result.variations, 200);
}
