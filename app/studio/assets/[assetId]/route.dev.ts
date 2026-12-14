import { z } from "zod";
import { requireStudioScope } from "@/lib/auth";
import { deliverStudioImage, imageHeaders } from "@/lib/cloudinary/delivery";
import { readStudioAsset } from "@/lib/data/studio/history";
import { matchesStudioContext } from "@/lib/studio/scope";

export async function GET(request: Request, { params }: { params: Promise<{ assetId: string }> }) {
  const scope = await requireStudioScope();
  if (process.env.NODE_ENV !== "development" || !matchesStudioContext(request, scope)) return new Response(null, { status: 404, headers: imageHeaders });

  const id = z.uuid().safeParse((await params).assetId);
  if (!id.success) return new Response(null, { status: 404, headers: imageHeaders });

  const asset = await readStudioAsset(scope, id.data);
  if (!asset) return new Response(null, { status: 404, headers: imageHeaders });
  return deliverStudioImage(asset.publicId, asset.format, asset.bytes);
}
