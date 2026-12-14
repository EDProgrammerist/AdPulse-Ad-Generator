import { z } from "zod";
import { requireStudioScope } from "@/lib/auth";
import { CloudinaryError } from "@/lib/cloudinary/assets";
import { imageHeaders } from "@/lib/cloudinary/delivery";
import { fetchRendition, previewTransformation } from "@/lib/cloudinary/renditions";
import { readFilledImage, readFillJob, readPreviewSource } from "@/lib/data/studio/preview";
import { readStudioAccess } from "@/lib/entitlements";
import { isLandscape, previewFilename, previewRatio } from "@/lib/studio/preview";
import { studioResponse, unavailableStudioBilling } from "@/lib/studio/request";
import { studioContextHeader, studioContextKey } from "@/lib/studio/scope";

export async function GET(request: Request, { params }: { params: Promise<{ assetId: string }> }) {
  const scope = await requireStudioScope();
  const id = z.uuid().safeParse((await params).assetId);
  if (process.env.NODE_ENV !== "development" || !id.success || request.headers.get(studioContextHeader) !== studioContextKey(scope)) {
    return studioResponse(null, 404);
  }
  const ratio = previewRatio.safeParse(new URL(request.url).searchParams.get("ratio"));
  if (!ratio.success) return studioResponse({ error: "Choose an available image ratio." }, 400);
  const access = await readStudioAccess(scope);
  if (!access) return unavailableStudioBilling();
  const source = await readPreviewSource(access.scope, id.data);
  if (!source) return studioResponse(null, 404);
  let image = source.asset;
  if (ratio.data === "16:9" && !isLandscape(image)) {
    const job = await readFillJob(source.chat.id, id.data);
    if (job?.status !== "succeeded") return studioResponse({ error: "The landscape image is still unavailable." }, 409);
    const child = await readFilledImage(job);
    if (!child) return studioResponse({ error: "Couldn’t load the saved landscape image." }, 502);
    image = child;
  }

  try {
    const transformation = previewTransformation(image, ratio.data, source.asset.headline, access.hdDownloads ? "hd" : "standard");
    const png = await fetchRendition(image, transformation, "png");
    return new Response(png, { headers: { ...imageHeaders, "Content-Type": "image/png", "Content-Length": String(png.byteLength),
      "Content-Disposition": `attachment; filename="${previewFilename(source.chat.title, ratio.data)}"` } });
  } catch (error) {
    console.error("Studio preview image failed", { errorType: error instanceof Error ? error.name : "unknown",
      detail: error instanceof CloudinaryError ? error.message : undefined });
    return studioResponse({ error: "Couldn’t render this preview. Try again." }, 502);
  }
}
