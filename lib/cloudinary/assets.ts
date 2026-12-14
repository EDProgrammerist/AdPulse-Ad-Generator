import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { maxPhotoBytes, photoFormat } from "../studio/uploads";
import type { StudioScope } from "../studio/scope";

export const assetMetadata = z.object({
  asset_id: z.string().min(1),
  public_id: z.string().min(1),
  resource_type: z.literal("image"),
  type: z.literal("authenticated"),
  format: photoFormat,
  width: z.int().positive(),
  height: z.int().positive(),
  bytes: z.int().positive(),
});

export class CloudinaryError extends Error {}

export function cloudinaryConfig() {
  const value = process.env.CLOUDINARY_URL;
  if (!value) throw new Error("CLOUDINARY_URL is missing. Set it for the development Cloudinary product environment.");
  const url = URL.parse(value);
  if (url?.protocol !== "cloudinary:" || !/^[a-z0-9_-]+$/i.test(url.hostname) || !url.username || !url.password) {
    throw new Error("CLOUDINARY_URL must use cloudinary://API_KEY:API_SECRET@CLOUD_NAME.");
  }
  return {
    cloudName: url.hostname,
    apiKey: decodeURIComponent(url.username),
    apiSecret: decodeURIComponent(url.password),
  };
}

export function basicAuthorization(apiKey: string, apiSecret: string) {
  return `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString("base64")}`;
}

export function imageMetadata(asset: z.infer<typeof assetMetadata>) {
  return {
    cloudinaryAssetId: asset.asset_id,
    publicId: asset.public_id,
    width: asset.width,
    height: asset.height,
    bytes: asset.bytes,
    format: asset.format,
  };
}

export function uploadsFolder({ userId, organizationId }: StudioScope) {
  const owner = createHash("sha256").update(organizationId ? JSON.stringify([organizationId, userId]) : userId).digest("hex");
  return `uploads/${owner}`;
}

export function uploadPublicId(scope: StudioScope, id: string) {
  return `${uploadsFolder(scope)}/${id}`;
}

export function signPhotoUpload(scope: StudioScope, issuedAt: Date) {
  const { cloudName } = cloudinaryConfig();
  const id = randomUUID();
  const parameters = {
    allowed_formats: photoFormat.options.join(","),
    asset_folder: uploadsFolder(scope),
    overwrite: "false",
    public_id: uploadPublicId(scope, id),
    timestamp: Math.floor(issuedAt.getTime() / 1000).toString(),
    type: "authenticated",
  };
  return {
    id,
    endpoint: `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
    fields: signCloudinaryParameters(parameters),
  };
}

export function signCloudinaryParameters<Parameters extends Record<string, string>>(parameters: Parameters) {
  const { apiKey, apiSecret } = cloudinaryConfig();
  const signed = Object.entries(parameters).sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`).join("&");
  const signature = createHash("sha256").update(signed + apiSecret).digest("hex");
  return { ...parameters, api_key: apiKey, signature };
}

export async function readAuthenticatedImage(publicId: string) {
  const image = await readStoredImage(publicId);
  return image && image.bytes <= maxPhotoBytes ? image : null;
}

export async function readStoredImage(publicId: string) {
  const { cloudName, apiKey, apiSecret } = cloudinaryConfig();
  try {
    const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/resources/image/authenticated/${encodeURIComponent(publicId)}`, {
      headers: { Authorization: basicAuthorization(apiKey, apiSecret) },
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new CloudinaryError(`Cloudinary Admin API returned ${response.status}.`);

    const parsed = assetMetadata.extend({ asset_folder: z.string().optional() }).safeParse(await response.json());
    if (!parsed.success || parsed.data.public_id !== publicId) return null;
    return { ...imageMetadata(parsed.data), folder: parsed.data.asset_folder };
  } catch (error) {
    if (error instanceof CloudinaryError) throw error;
    throw new CloudinaryError("Could not verify the image with Cloudinary.", { cause: error });
  }
}

export async function readPendingPhoto(scope: StudioScope, id: string) {
  const asset = await readAuthenticatedImage(uploadPublicId(scope, id));
  return asset?.folder === uploadsFolder(scope) ? asset : null;
}

export async function uploadAuthenticatedImage(file: File, publicId: string) {
  const image = await uploadPrivateImage(file, publicId);
  if (image.bytes > maxPhotoBytes) throw new Error("Cloudinary returned an oversized seed image.");
  return image;
}

export async function uploadPrivateImage(file: File | string, publicId: string) {
  const { cloudName, apiKey, apiSecret } = cloudinaryConfig();
  const form = new FormData();
  form.set("file", file);
  form.set("public_id", publicId);
  form.set("type", "authenticated");
  form.set("overwrite", "false");
  form.set("allowed_formats", photoFormat.options.join(","));

  const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
    method: "POST",
    headers: { Authorization: basicAuthorization(apiKey, apiSecret) },
    body: form,
    redirect: "error",
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new CloudinaryError(`Cloudinary refused the authenticated image upload (${response.status}).`);

  const parsed = assetMetadata.safeParse(await response.json());
  if (!parsed.success || parsed.data.public_id !== publicId) {
    throw new CloudinaryError("Cloudinary returned unexpected authenticated image metadata.");
  }
  return imageMetadata(parsed.data);
}

export function authenticatedImageUrl(publicId: string, format: string) {
  const path = `${deliveryPublicId(publicId)}.${photoFormat.parse(format)}`;
  return signedImageUrl(path, `v1/${path}`);
}

export function authenticatedRenditionUrl(publicId: string, transformation: string) {
  const path = deliveryPublicId(publicId);
  return signedImageUrl(`${transformation}/${path}`, `${transformation}/v1/${path}`);
}

function deliveryPublicId(publicId: string) {
  return publicId.split("/").map(encodeURIComponent).join("/");
}

function signedImageUrl(signaturePath: string, deliveryPath: string) {
  const { cloudName, apiSecret } = cloudinaryConfig();
  const signature = createHash("sha256").update(signaturePath + apiSecret).digest("base64url").slice(0, 8);
  return `https://res.cloudinary.com/${cloudName}/image/authenticated/s--${signature}--/${deliveryPath}`;
}
