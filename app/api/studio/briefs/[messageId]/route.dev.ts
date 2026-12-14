import { z } from "zod";
import { requireStudioScope } from "@/lib/auth";
import { readOwnedEdit } from "@/lib/data/studio/edits";
import { readOwnedVariations } from "@/lib/data/studio/generations";
import { readStudioAccess } from "@/lib/entitlements";
import { scheduleGenerationRecovery } from "@/lib/jobs/schedule";
import { studioResponse, unavailableStudioBilling } from "@/lib/studio/request";
import { matchesStudioContext } from "@/lib/studio/scope";

export async function GET(request: Request, { params }: { params: Promise<{ messageId: string }> }) {
  const scope = await requireStudioScope();
  const id = z.uuid().safeParse((await params).messageId);
  if (process.env.NODE_ENV !== "development" || !id.success || !matchesStudioContext(request, scope)) return studioResponse(null, 404);
  const access = await readStudioAccess(scope);
  if (!access) return unavailableStudioBilling();
  const result = await readOwnedVariations(access.scope, id.data);
  if (result) {
    scheduleGenerationRecovery(result.jobs);
    return studioResponse(result.variations, 200);
  }
  const edit = await readOwnedEdit(access.scope, id.data);
  if (!edit) return studioResponse(null, 404);
  scheduleGenerationRecovery(edit.jobs);
  return studioResponse(edit.edit, 200);
}
