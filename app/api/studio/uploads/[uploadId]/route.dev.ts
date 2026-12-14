import { z } from "zod";
import { requireStudioScope } from "@/lib/auth";
import { readPendingPhoto } from "@/lib/cloudinary/assets";
import { deliverStudioImage, imageHeaders } from "@/lib/cloudinary/delivery";
import { matchesStudioContext } from "@/lib/studio/scope";

export async function GET(request: Request, { params }: { params: Promise<{ uploadId: string }> }) {
  const scope = await requireStudioScope();
  if (process.env.NODE_ENV !== "development" || !matchesStudioContext(request, scope)) return new Response(null, { status: 404, headers: imageHeaders });
  const id = z.uuid().safeParse((await params).uploadId);
  if (!id.success) return new Response(null, { status: 404, headers: imageHeaders });

  try {
    const photo = await readPendingPhoto(scope, id.data);
    if (!photo) return new Response(null, { status: 404, headers: imageHeaders });
    return deliverStudioImage(photo.publicId, photo.format, photo.bytes);
  } catch (error) {
    console.error("Cloudinary draft photo lookup failed", { errorType: error instanceof Error ? error.name : "unknown" });
    return new Response(null, { status: 502, headers: imageHeaders });
  }
}
