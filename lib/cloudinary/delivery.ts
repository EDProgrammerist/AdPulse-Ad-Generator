import "server-only";

import { authenticatedImageUrl } from "./assets";

export const imageHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export async function deliverStudioImage(publicId: string, format: string) {
  try {
    const image = await fetch(authenticatedImageUrl(publicId, format), {
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
      redirect: "error",
    });
    const contentType = image.headers.get("Content-Type");
    if (image.ok && contentType && /^image\/(jpeg|png|webp)$/.test(contentType)) {
      return new Response(image.body, { headers: { ...imageHeaders, "Content-Type": contentType } });
    }
    console.error("Cloudinary image delivery failed", { status: image.status });
  } catch (error) {
    console.error("Cloudinary image delivery failed", { errorType: error instanceof Error ? error.name : "unknown" });
  }
  return new Response(null, { status: 502, headers: imageHeaders });
}
