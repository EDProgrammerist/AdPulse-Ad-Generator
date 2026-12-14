import { z } from "zod";
import { studioVariations, variationCount } from "./variations";

export const maxPhotoBytes = 10 * 1024 * 1024;
export const maxPromptLength = 500;
export const photoFormat = z.enum(["jpg", "jpeg", "png", "webp"]);
export const photoFile = z.object({
  type: z.enum(["image/jpeg", "image/png", "image/webp"]),
  size: z.int().positive().max(maxPhotoBytes),
});

export const uploadTicket = z.object({
  id: z.uuid(),
  endpoint: z.url({ protocol: /^https$/, hostname: /^api\.cloudinary\.com$/ }),
  fields: z.record(z.string(), z.string()),
});

export const studioSubmission = z.strictObject({
  requestId: z.uuid(),
  chatId: z.uuid().optional(),
  prompt: z.string().trim().min(1).max(maxPromptLength),
  variationCount: variationCount.optional(),
  photo: z.strictObject({ kind: z.enum(["upload", "saved"]), id: z.uuid() }),
});

export const savedSubmission = z.object({
  chatId: z.uuid(),
  title: z.string(),
  chatTime: z.string(),
  messageId: z.uuid(),
  messageTime: z.string(),
  photoId: z.uuid(),
  variations: studioVariations.optional(),
});

export type StudioSubmission = z.infer<typeof studioSubmission>;

export function draftImagePath(id: string, context: string) {
  return `/api/studio/uploads/${id}?context=${encodeURIComponent(context)}`;
}

export function savedImagePath(id: string, context: string) {
  return `/studio/assets/${id}?context=${encodeURIComponent(context)}`;
}
