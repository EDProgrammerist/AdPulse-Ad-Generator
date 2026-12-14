import { z } from "zod";
import { requireStudioScope } from "@/lib/auth";
import { readOwnedEdit } from "@/lib/data/studio/edits";
import { readOwnedVariations } from "@/lib/data/studio/generations";
import { scheduleGenerationRecovery } from "@/lib/jobs/schedule";
import { studioResponse } from "@/lib/studio/request";
import { matchesStudioContext } from "@/lib/studio/scope";

export async function GET(request: Request, { params }: { params: Promise<{ messageId: string }> }) {
  const scope = await requireStudioScope();
  const id = z.uuid().safeParse((await params).messageId);
  if (process.env.NODE_ENV !== "development" || !id.success || !matchesStudioContext(request, scope)) return studioResponse(null, 404);
  const result = await readOwnedVariations(scope, id.data);
  if (result) {
    scheduleGenerationRecovery(result.jobs);
    return studioResponse(result.variations, 200);
  }
  const edit = await readOwnedEdit(scope, id.data);
  if (!edit) return studioResponse(null, 404);
  scheduleGenerationRecovery(edit.jobs);
  return studioResponse(edit.edit, 200);
}
