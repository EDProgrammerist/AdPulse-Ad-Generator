import { z } from "zod";
import { basicAuthorization, cloudinaryConfig, CloudinaryError, readStoredImage, uploadPrivateImage } from "./assets";

export const generationModel = "gpt-image-2.5-flare-edit";
const maxResultBytes = 16 * 1024 * 1024;
const taskIdSchema = z.string().regex(/^[a-f0-9]{1,256}$/);
const resultUrlSchema = z.url({ protocol: /^https$/, hostname: /^upload-[a-z0-9-]+\.cloudinary\.com$/ }).max(255);
const taskEnvelope = z.object({ data: z.object({
  task_id: taskIdSchema,
  status: z.enum(["pending", "processing", "completed", "failed"]),
  result: z.unknown(),
}) });
const resultSchema = z.object({ assets: z.tuple([z.object({
  format: z.literal("png"),
  bytes: z.int().positive().max(maxResultBytes),
  model: z.object({ id: z.literal(generationModel) }),
  storage: z.object({ storage_type: z.literal("temporary"), secure_url: resultUrlSchema }),
})]) });

export class GenerationRejected extends Error {
  constructor(readonly status: number) {
    super(`Cloudinary rejected generation (${status}).`);
  }
}

function generationRequest(path: string, init: RequestInit) {
  const { cloudName, apiKey, apiSecret } = cloudinaryConfig();
  const headers = new Headers(init.headers);
  headers.set("Authorization", basicAuthorization(apiKey, apiSecret));
  return fetch(`https://api.cloudinary.com/v2/generate/${cloudName}/${path}`, {
    ...init, headers, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(12_000),
  });
}

export async function startGeneration(prompt: string, referenceAssetId: string) {
  const response = await generationRequest("image_to_image", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      prompt,
      reference_images: [{ source_type: "managed_asset", asset_id: referenceAssetId }],
      model: { id: generationModel },
      image_size: { aspect_ratio: "1:1", resolution: "1K" },
      format: "png",
      target: { target_type: "temporary" },
      async: true,
    }),
  });
  if (response.status >= 400 && response.status < 500 && response.status !== 408) throw new GenerationRejected(response.status);
  if (!response.ok) throw new CloudinaryError(`Cloudinary generation returned ${response.status}.`);
  return taskEnvelope.parse(await response.json()).data.task_id;
}

export async function checkGeneration(id: string) {
  const response = await generationRequest(`tasks/${taskIdSchema.parse(id)}`, {});
  if (!response.ok) throw new CloudinaryError(`Cloudinary task check returned ${response.status}.`);
  const task = taskEnvelope.parse(await response.json()).data;
  if (task.task_id !== id) throw new CloudinaryError("Cloudinary returned a different task.");
  if (task.status !== "completed") return { status: task.status };
  const result = resultSchema.safeParse(task.result);
  if (!result.success) return { status: "invalid" } as const;
  return { status: "completed", url: result.data.assets[0].storage.secure_url } as const;
}

export function generationPublicId(id: string) {
  return `generations/${id}`;
}

export async function findGeneratedImage(id: string) {
  const image = await readStoredImage(generationPublicId(id));
  if (!image) return null;
  if (image.format !== "png" || image.bytes > maxResultBytes) throw new CloudinaryError("Invalid stored generation metadata.");
  const { cloudinaryAssetId, publicId, width, height, bytes, format } = image;
  return { cloudinaryAssetId, publicId, width, height, bytes, format };
}

export async function storeGeneratedImage(id: string, resultUrl: string) {
  const url = new URL(resultUrlSchema.parse(resultUrl));
  const { cloudName } = cloudinaryConfig();
  const prefix = `/v2/${cloudName}/uploads/`;
  if (url.username || url.password || url.port || !url.pathname.startsWith(prefix)
    || !/^[a-f0-9]{32}\/stream$/.test(url.pathname.slice(prefix.length))) {
    throw new CloudinaryError("Invalid Cloudinary result URL.");
  }
  const image = await uploadPrivateImage(url.href, generationPublicId(id));
  if (image.format !== "png" || image.bytes > maxResultBytes) throw new CloudinaryError("Invalid uploaded generation metadata.");
  return image;
}
