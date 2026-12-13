import { z } from "zod";
import { requireUserId } from "@/lib/auth";
import { deliverStudioImage, imageHeaders } from "@/lib/cloudinary/delivery";
import { readStudioAsset } from "@/lib/data/studio/history";

export async function GET(_request: Request, { params }: { params: Promise<{ assetId: string }> }) {
  const userId = await requireUserId();
  if (process.env.NODE_ENV !== "development") return new Response(null, { status: 404, headers: imageHeaders });

  const id = z.uuid().safeParse((await params).assetId);
  if (!id.success) return new Response(null, { status: 404, headers: imageHeaders });

  const asset = await readStudioAsset(userId, id.data);
  if (!asset) return new Response(null, { status: 404, headers: imageHeaders });
  return deliverStudioImage(asset.publicId, asset.format, asset.bytes);
}
