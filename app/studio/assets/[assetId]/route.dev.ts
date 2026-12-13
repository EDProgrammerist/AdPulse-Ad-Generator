import { z } from "zod";
import { requireUserId } from "@/lib/auth";
import { authenticatedImageUrl } from "@/lib/cloudinary/assets";
import { readStudioAsset } from "@/lib/data/studio/history";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export async function GET(_request: Request, { params }: { params: Promise<{ assetId: string }> }) {
  const userId = await requireUserId();
  if (process.env.NODE_ENV !== "development") return new Response(null, { status: 404, headers });

  const id = z.uuid().safeParse((await params).assetId);
  if (!id.success) return new Response(null, { status: 404, headers });

  const asset = await readStudioAsset(userId, id.data);
  if (!asset) return new Response(null, { status: 404, headers });

  const image = await fetch(authenticatedImageUrl(asset.publicId, asset.format), {
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const contentType = image.headers.get("Content-Type");
  if (!image.ok || !contentType || !/^image\/(jpeg|png|webp)$/.test(contentType)) {
    console.error("Cloudinary image delivery failed", { assetId: asset.id, status: image.status });
    return new Response(null, { status: 502, headers });
  }

  return new Response(image.body, { headers: { ...headers, "Content-Type": contentType } });
}
