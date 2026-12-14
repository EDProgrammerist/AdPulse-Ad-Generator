import { editSubmission } from "@/lib/actions/ad-edits";
import { requireStudioScope } from "@/lib/auth";
import { readOwnedEdit, saveEdit } from "@/lib/data/studio/edits";
import { GenerationLimitError, isUniqueViolation } from "@/lib/data/studio/generations";
import { messageTime, sidebarDate } from "@/lib/data/studio/history";
import { generationLimit } from "@/lib/entitlements";
import { scheduleQueuedGenerations } from "@/lib/jobs/schedule";
import { readStudioPayload, studioResponse } from "@/lib/studio/request";
import { matchesStudioContext } from "@/lib/studio/scope";

export async function POST(request: Request) {
  const scope = await requireStudioScope();
  if (process.env.NODE_ENV !== "development" || !matchesStudioContext(request, scope)) return studioResponse(null, 404);
  const submission = editSubmission.safeParse(await readStudioPayload(request));
  if (!submission.success) return studioResponse({ error: "Select an ad and enter a prompt of up to 500 characters." }, 400);

  try {
    const saved = await saveEdit(scope, submission.data, await generationLimit());
    if (saved.status === "missing") return studioResponse(null, 404);
    if (saved.status === "active") return studioResponse({ error: "This action is already running on this version." }, 409);
    if (saved.status === "conflict") return studioResponse({ error: "This request was already saved with different details." }, 409);
    const result = await readOwnedEdit(scope, saved.messageId);
    if (!result) throw new Error("Saved edit could not be read.");
    scheduleQueuedGenerations(result.jobs);
    return studioResponse({ messageId: saved.messageId, messageTime: messageTime.format(saved.createdAt),
      chatTime: sidebarDate.format(saved.createdAt), edit: result.edit }, 200);
  } catch (error) {
    if (error instanceof GenerationLimitError) return studioResponse({ error: "You’ve reached your monthly generation limit." }, 429);
    if (isUniqueViolation(error)) return studioResponse({ error: "This request was already saved with different details." }, 409);
    console.error("Studio edit save failed", { errorType: error instanceof Error ? error.name : "unknown" });
    return studioResponse({ error: "Couldn’t save the edit. Try again." }, 500);
  }
}
