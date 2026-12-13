import "server-only";

import { authenticatedImageUrl } from "./assets";

export const imageHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export async function deliverStudioImage(publicId: string, format: string, expectedBytes: number) {
  const url = authenticatedImageUrl(publicId, format);
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const image = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(15_000), redirect: "error" });
      const contentType = image.headers.get("Content-Type");
      if (!image.ok || !contentType || !/^image\/(jpeg|png|webp)$/.test(contentType)) {
        await image.body?.cancel();
        console.error("Cloudinary image delivery failed", { status: image.status });
        if (image.status < 500 && image.status !== 429) break;
        continue;
      }
      const bytes = await image.arrayBuffer();
      if (bytes.byteLength === expectedBytes) {
        return new Response(bytes, { headers: { ...imageHeaders, "Content-Type": contentType, "Content-Length": String(expectedBytes) } });
      }
      console.error("Cloudinary image delivery returned a different byte count", { actualBytes: bytes.byteLength, expectedBytes });
    } catch (error) {
      console.error("Cloudinary image delivery failed", { errorType: error instanceof Error ? error.name : "unknown" });
    }
  }
  return new Response(null, { status: 502, headers: imageHeaders });
}
