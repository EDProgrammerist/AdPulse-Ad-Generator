import { requireUserId } from "@/lib/auth";
import { CloudinaryError } from "@/lib/cloudinary/assets";
import { readStudioPayload, studioResponse } from "@/lib/studio/request";
import { saveVerifiedBrief } from "@/lib/studio/save-brief";
import { studioSubmission } from "@/lib/studio/uploads";

export async function POST(request: Request) {
  const userId = await requireUserId();
  if (process.env.NODE_ENV !== "development") return studioResponse(null, 404);

  const submission = studioSubmission.safeParse(await readStudioPayload(request));
  if (!submission.success) {
    return studioResponse({ error: "Add a product photo and a prompt of up to 500 characters." }, 400);
  }
  try {
    const result = await saveVerifiedBrief(userId, submission.data);
    if (result.status === "saved") return studioResponse(result.data, 200);
    if (result.status === "conflict") {
      return studioResponse({ error: "This request was already saved with different details." }, 409);
    }
    return studioResponse({ error: "Chat or photo unavailable. Choose a product photo and try again." }, 404);
  } catch (error) {
    console.error("Studio brief save failed", { errorType: error instanceof Error ? error.name : "unknown" });
    if (error instanceof CloudinaryError) {
      return studioResponse({ error: "Couldn’t verify the photo with Cloudinary. Try again." }, 502);
    }
    return studioResponse({ error: "Couldn’t save your chat. Try again." }, 500);
  }
}
