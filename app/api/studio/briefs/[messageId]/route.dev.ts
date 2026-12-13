import { z } from "zod";
import { requireUserId } from "@/lib/auth";
import { readOwnedEdit } from "@/lib/data/studio/edits";
import { readOwnedVariations } from "@/lib/data/studio/generations";
import { scheduleGenerationRecovery } from "@/lib/jobs/schedule";
import { studioResponse } from "@/lib/studio/request";

export async function GET(_request: Request, { params }: { params: Promise<{ messageId: string }> }) {
  const userId = await requireUserId();
  const id = z.uuid().safeParse((await params).messageId);
  if (process.env.NODE_ENV !== "development" || !id.success) return studioResponse(null, 404);
  const result = await readOwnedVariations(userId, id.data);
  if (result) {
    scheduleGenerationRecovery(result.jobs);
    return studioResponse(result.variations, 200);
  }
  const edit = await readOwnedEdit(userId, id.data);
  if (!edit) return studioResponse(null, 404);
  scheduleGenerationRecovery(edit.jobs);
  return studioResponse(edit.edit, 200);
}
