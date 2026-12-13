import { requireUserId } from "@/lib/auth";
import { signPhotoUpload } from "@/lib/cloudinary/assets";
import { readStudioPayload, studioResponse } from "@/lib/studio/request";
import { photoFile } from "@/lib/studio/uploads";

export async function POST(request: Request) {
  const userId = await requireUserId();
  if (process.env.NODE_ENV !== "development") return studioResponse(null, 404);

  if (!photoFile.safeParse(await readStudioPayload(request)).success) {
    return studioResponse({ error: "Choose a JPG, PNG or WebP photo up to 10 MB." }, 400);
  }
  try {
    return studioResponse(signPhotoUpload(userId), 200);
  } catch (error) {
    console.error("Cloudinary upload signing failed", { errorType: error instanceof Error ? error.name : "unknown" });
    return studioResponse({ error: "Couldn’t start the photo upload. Try again." }, 502);
  }
}
