import { z } from "zod";
import { dimensions, isLandscape, type Dimensions } from "@/lib/studio/preview";
import { assetMetadata, basicAuthorization, cloudinaryConfig, CloudinaryError, imageMetadata } from "./assets";
import { findGeneratedImage, GenerationRejected, generationPublicId } from "./generation";
import { fetchRendition } from "./renditions";

type FillSource = Dimensions & { publicId: string; format: string };
const maxFillBytes = 16 * 1024 * 1024;
const fillDimensions = dimensions.refine(size => isLandscape(size) && size.width <= 1920);
const pendingUpload = z.object({ status: z.literal("pending") });

export function readFillSize(providerInput: string) {
  return fillDimensions.parse(JSON.parse(providerInput));
}

function validateFilledImage(image: ReturnType<typeof imageMetadata>, size: Dimensions) {
  if (image.width !== size.width || image.height !== size.height || image.format !== "png" || image.bytes > maxFillBytes) {
    throw new CloudinaryError("Cloudinary returned an invalid landscape image.");
  }
  return image;
}

export async function startFill(id: string, source: FillSource, size: Dimensions) {
  const { cloudName, apiKey, apiSecret } = cloudinaryConfig();
  const publicId = generationPublicId(id);
  const opaque = await fetchRendition(source, source.format === "jpg" || source.format === "jpeg" ? "" : "b_white/f_jpg", "jpg");
  if (opaque.byteLength > maxFillBytes) throw new CloudinaryError("The landscape source is too large.");
  const file = new Blob([opaque], { type: "image/jpeg" });
  const body = new FormData();
  body.set("file", file, "source.jpg");
  body.set("public_id", publicId);
  body.set("type", "authenticated");
  body.set("overwrite", "false");
  body.set("format", "png");
  body.set("transformation", `b_gen_fill,c_pad,h_${size.height},w_${size.width}`);
  const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
    method: "POST", body, headers: { Authorization: basicAuthorization(apiKey, apiSecret) },
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(18_000),
  });
  if (response.status === 420) {
    if (pendingUpload.safeParse(await response.json()).success) return null;
    throw new CloudinaryError("Cloudinary returned an unclear landscape upload status (420).");
  }
  if (response.status >= 400 && response.status < 500 && response.status !== 408) throw new GenerationRejected(response.status);
  if (!response.ok) throw new CloudinaryError(`Cloudinary landscape upload returned ${response.status}.`);
  const result = assetMetadata.safeParse(await response.json());
  if (!result.success || result.data.public_id !== publicId) throw new CloudinaryError("Cloudinary returned unexpected landscape metadata.");
  return validateFilledImage(imageMetadata(result.data), size);
}

export async function findFilledImage(id: string, size: Dimensions) {
  const image = await findGeneratedImage(id);
  return image ? validateFilledImage(image, size) : null;
}
