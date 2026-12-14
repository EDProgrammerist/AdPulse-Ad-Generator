import { z } from "zod";
import type { Ratio } from "@/lib/data/studio/types";
import { standardExportEdge } from "@/lib/plans";
import { previewSize, type Dimensions } from "@/lib/studio/preview";
import { authenticatedImageUrl, authenticatedRenditionUrl, cloudinaryConfig, CloudinaryError, signCloudinaryParameters } from "./assets";

type SourceImage = Dimensions & { publicId: string; format: string };
const eagerResponse = z.object({ public_id: z.string(), type: z.literal("authenticated"), eager: z.tuple([
  z.object({ format: z.enum(["png", "jpg"]), width: z.int().positive(), height: z.int().positive() }),
]) });

function escapeText(text: string) {
  const encoded = encodeURIComponent(text.toWellFormed()).replace(/[!'()*]/g,
    character => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
  return encodeURIComponent(encoded);
}

export function standardRendition({ width, height }: Dimensions) {
  return Math.max(width, height) > standardExportEdge ? `c_limit,h_${standardExportEdge},w_${standardExportEdge}` : "";
}

export function previewTransformation(image: SourceImage, ratio: Ratio, headline: string | null, quality: "standard" | "hd") {
  const { width, height } = previewSize(image, ratio);
  const parts: string[] = [];
  if (width !== image.width || height !== image.height) {
    parts.push(`c_fill,${ratio === "4:5" ? "g_auto," : ""}h_${height},w_${width}`);
  }
  if (headline) {
    const size = Math.max(1, Math.round(Math.min(width, height) * 0.06));
    const textWidth = Math.max(1, Math.floor(width * 0.88));
    const inset = Math.floor(height * 0.06);
    parts.push(`b_black,c_fit,co_white,l_text:Arial_${size}_bold_center:${escapeText(headline)},w_${textWidth}`,
      `fl_layer_apply,fl_no_overflow,g_south,y_${inset}`);
  }
  const resize = quality === "standard" ? standardRendition({ width, height }) : "";
  if (resize) parts.push(resize);
  if (parts.length || image.format !== "png") parts.push("f_png");
  return parts.join("/");
}

async function prepareRendition(publicId: string, transformation: string, format: "jpg" | "png") {
  const { cloudName } = cloudinaryConfig();
  const fields = signCloudinaryParameters({ public_id: publicId, type: "authenticated", eager: `${transformation}/`,
    timestamp: Math.floor(Date.now() / 1000).toString() });
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.set(name, value);
  const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/explicit`, {
    method: "POST", body, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new CloudinaryError(`Cloudinary could not prepare the image (${response.status}).`);
  const result = eagerResponse.safeParse(await response.json());
  if (!result.success || result.data.public_id !== publicId || result.data.eager[0].format !== format) {
    throw new CloudinaryError("Cloudinary returned unexpected rendition metadata.");
  }
}

async function readRendition(url: string, format: "jpg" | "png") {
  const contentType = format === "jpg" ? "image/jpeg" : "image/png";
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, { headers: { "Accept-Encoding": "identity" }, cache: "no-store",
        redirect: "error", signal: AbortSignal.timeout(15_000) });
      if (!response.ok || response.headers.has("X-Cld-Error") || response.headers.get("Content-Type") !== contentType) {
        await response.body?.cancel();
        if (response.status === 401 || response.status === 404) return null;
        if (attempt === 0 && response.status >= 500) continue;
        throw new CloudinaryError(`Cloudinary image delivery failed (${response.status}).`);
      }
      const bytes = await response.arrayBuffer();
      if (!bytes.byteLength) throw new CloudinaryError("Cloudinary returned an empty rendition.");
      return bytes;
    } catch (error) {
      if (attempt > 0 || error instanceof CloudinaryError) throw error;
    }
  }
}

export async function fetchRendition(image: SourceImage, transformation: string, format: "jpg" | "png") {
  const url = transformation ? authenticatedRenditionUrl(image.publicId, transformation) : authenticatedImageUrl(image.publicId, image.format);
  let bytes = await readRendition(url, format);
  if (transformation && !bytes) {
    await prepareRendition(image.publicId, transformation, format);
    bytes = await readRendition(url, format);
  }
  if (!bytes) throw new CloudinaryError("The authenticated Cloudinary rendition is unavailable.");
  return bytes;
}
