import { z } from "zod";
import { requireStudioScope } from "@/lib/auth";
import { deliverStudioImage, imageHeaders } from "@/lib/cloudinary/delivery";
import { fetchRendition, standardRendition } from "@/lib/cloudinary/renditions";
import { readStudioAsset } from "@/lib/data/studio/history";
import { readStudioAccess } from "@/lib/entitlements";
import { matchesStudioContext } from "@/lib/studio/scope";

export async function GET(request: Request, { params }: { params: Promise<{ assetId: string }> }) {
  const scope = await requireStudioScope();
  if (process.env.NODE_ENV !== "development" || !matchesStudioContext(request, scope)) return new Response(null, { status: 404, headers: imageHeaders });

  const id = z.uuid().safeParse((await params).assetId);
  if (!id.success) return new Response(null, { status: 404, headers: imageHeaders });

  const access = await readStudioAccess(scope);
  if (!access) return new Response(null, { status: 503, headers: imageHeaders });
  const asset = await readStudioAsset(access.scope, id.data);
  if (!asset) return new Response(null, { status: 404, headers: imageHeaders });
  const resize = asset.kind === "result" && !access.hdDownloads ? standardRendition(asset) : "";
  if (resize) {
    try {
      const png = await fetchRendition(asset, `${resize}/f_png`, "png");
      return new Response(png, { headers: { ...imageHeaders, "Content-Type": "image/png", "Content-Length": String(png.byteLength) } });
    } catch (error) {
      console.error("Studio thumbnail rendering failed", { errorType: error instanceof Error ? error.name : "unknown" });
      return new Response(null, { status: 502, headers: imageHeaders });
    }
  }
  return deliverStudioImage(asset.publicId, asset.format, asset.bytes);
}
