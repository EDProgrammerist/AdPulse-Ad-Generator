import { createHash } from "node:crypto";
import { z } from "zod";

const imageFormat = z.enum(["jpg", "jpeg", "png", "webp"]);
const assetMetadata = z.object({
  asset_id: z.string().min(1),
  public_id: z.string().min(1),
  resource_type: z.literal("image"),
  type: z.literal("authenticated"),
  format: imageFormat,
  width: z.int().positive(),
  height: z.int().positive(),
  bytes: z.int().positive(),
});

function cloudinaryConfig() {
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

export async function uploadAuthenticatedImage(file: File, publicId: string) {
  const { cloudName, apiKey, apiSecret } = cloudinaryConfig();
  const form = new FormData();
  form.set("file", file);
  form.set("public_id", publicId);
  form.set("type", "authenticated");
  form.set("overwrite", "false");

  const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString("base64")}` },
    body: form,
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`Cloudinary refused the seed image upload (${response.status}).`);

  const parsed = assetMetadata.safeParse(await response.json());
  if (!parsed.success || parsed.data.public_id !== publicId || parsed.data.bytes > 10 * 1024 * 1024) {
    throw new Error("Cloudinary returned unexpected metadata for the seed image.");
  }
  const asset = parsed.data;
  return {
    cloudinaryAssetId: asset.asset_id,
    publicId: asset.public_id,
    width: asset.width,
    height: asset.height,
    bytes: asset.bytes,
    format: asset.format,
  };
}

export function authenticatedImageUrl(publicId: string, format: string) {
  const { cloudName, apiSecret } = cloudinaryConfig();
  const path = `${publicId.split("/").map(encodeURIComponent).join("/")}.${imageFormat.parse(format)}`;
  const signature = createHash("sha256").update(path + apiSecret).digest("base64url").slice(0, 8);
  return `https://res.cloudinary.com/${cloudName}/image/authenticated/s--${signature}--/v1/${path}`;
}
