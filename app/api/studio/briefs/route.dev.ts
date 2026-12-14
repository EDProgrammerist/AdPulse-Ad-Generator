import { requireStudioScope } from "@/lib/auth";
import { CloudinaryError } from "@/lib/cloudinary/assets";
import { GenerationLimitError } from "@/lib/data/studio/generations";
import { readStudioAccess } from "@/lib/entitlements";
import { scheduleQueuedGenerations } from "@/lib/jobs/schedule";
import { readStudioPayload, studioGenerationLimit, studioResponse, unavailableStudioBilling } from "@/lib/studio/request";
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
  const access = await readStudioAccess(scope);
  if (!access) return unavailableStudioBilling();
  try {
    const result = await saveVerifiedBrief(access.scope, submission.data, access.monthlyGenerations, access.variationsPerRequest);
    if (result.status === "saved") {
      scheduleQueuedGenerations(result.jobs);
      return studioResponse(result.data, 200);
    }
    if (result.status === "conflict") {
      return studioResponse({ error: "This request was already saved with different details." }, 409);
    }
    if (result.status === "variationLimit") return studioResponse({ error: "Your plan allows two variations per request." }, 403);
    return studioResponse(unavailable, 404);
  } catch (error) {
    if (error instanceof GenerationLimitError) return studioGenerationLimit(access.generationBlocked);
    console.error("Studio brief save failed", { errorType: error instanceof Error ? error.name : "unknown" });
    if (error instanceof CloudinaryError) {
      return studioResponse({ error: "Couldn’t verify the photo with Cloudinary. Try again." }, 502);
    }
    return studioResponse({ error: "Couldn’t save your chat. Try again." }, 500);
  }
}
