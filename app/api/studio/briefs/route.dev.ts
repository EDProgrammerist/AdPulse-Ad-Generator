import { requireStudioScope } from "@/lib/auth";
import { CloudinaryError } from "@/lib/cloudinary/assets";
import { GenerationLimitError } from "@/lib/data/studio/generations";
import { generationLimit } from "@/lib/entitlements";
import { scheduleQueuedGenerations } from "@/lib/jobs/schedule";
import { readStudioPayload, studioResponse } from "@/lib/studio/request";
import { saveVerifiedBrief } from "@/lib/studio/save-brief";
import { matchesStudioContext } from "@/lib/studio/scope";
import { studioSubmission } from "@/lib/studio/uploads";

export async function POST(request: Request) {
  const scope = await requireStudioScope();
  if (process.env.NODE_ENV !== "development") return studioResponse(null, 404);
  const unavailable = { error: "Chat or photo unavailable. Choose a product photo and try again." };
  if (!matchesStudioContext(request, scope)) return studioResponse(unavailable, 404);

  const submission = studioSubmission.safeParse(await readStudioPayload(request));
  if (!submission.success) {
    return studioResponse({ error: "Add a product photo and a prompt of up to 500 characters." }, 400);
  }
  try {
    const result = await saveVerifiedBrief(scope, submission.data, await generationLimit());
    if (result.status === "saved") {
      scheduleQueuedGenerations(result.jobs);
      return studioResponse(result.data, 200);
    }
    if (result.status === "conflict") {
      return studioResponse({ error: "This request was already saved with different details." }, 409);
    }
    return studioResponse(unavailable, 404);
  } catch (error) {
    if (error instanceof GenerationLimitError) {
      return studioResponse({ error: "You need two available generations to send this prompt." }, 429);
    }
    console.error("Studio brief save failed", { errorType: error instanceof Error ? error.name : "unknown" });
    if (error instanceof CloudinaryError) {
      return studioResponse({ error: "Couldn’t verify the photo with Cloudinary. Try again." }, 502);
    }
    return studioResponse({ error: "Couldn’t save your chat. Try again." }, 500);
  }
}
