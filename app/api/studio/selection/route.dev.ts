import { assetSelection } from "@/lib/actions/ad-edits";
import { requireStudioScope } from "@/lib/auth";
import { selectStudioAsset } from "@/lib/data/studio/edits";
import { readStudioAccess } from "@/lib/entitlements";
import { readStudioPayload, studioResponse, unavailableStudioBilling } from "@/lib/studio/request";
import { matchesStudioContext } from "@/lib/studio/scope";

export async function POST(request: Request) {
  const scope = await requireStudioScope();
  if (process.env.NODE_ENV !== "development" || !matchesStudioContext(request, scope)) return studioResponse(null, 404);
  const selection = assetSelection.safeParse(await readStudioPayload(request));
  if (!selection.success) return studioResponse({ error: "Choose a saved version." }, 400);
  const access = await readStudioAccess(scope);
  if (!access) return unavailableStudioBilling();
  try {
    const { chatId, assetId } = selection.data;
    if (!await selectStudioAsset(access.scope, chatId, assetId)) return studioResponse(null, 404);
    return studioResponse({ assetId }, 200);
  } catch (error) {
    console.error("Studio selection save failed", { errorType: error instanceof Error ? error.name : "unknown" });
    return studioResponse({ error: "Couldn’t save the selected version. Select it again to retry." }, 500);
  }
}
