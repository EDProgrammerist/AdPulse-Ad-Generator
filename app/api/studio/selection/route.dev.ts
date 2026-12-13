import { assetSelection } from "@/lib/actions/ad-edits";
import { requireUserId } from "@/lib/auth";
import { selectStudioAsset } from "@/lib/data/studio/edits";
import { readStudioPayload, studioResponse } from "@/lib/studio/request";

export async function POST(request: Request) {
  const userId = await requireUserId();
  if (process.env.NODE_ENV !== "development") return studioResponse(null, 404);
  const selection = assetSelection.safeParse(await readStudioPayload(request));
  if (!selection.success) return studioResponse({ error: "Choose a saved version." }, 400);
  try {
    const { chatId, assetId } = selection.data;
    if (!await selectStudioAsset(userId, chatId, assetId)) return studioResponse(null, 404);
    return studioResponse({ assetId }, 200);
  } catch (error) {
    console.error("Studio selection save failed", { errorType: error instanceof Error ? error.name : "unknown" });
    return studioResponse({ error: "Couldn’t save the selected version. Select it again to retry." }, 500);
  }
}
