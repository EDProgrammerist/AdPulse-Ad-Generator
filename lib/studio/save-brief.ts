import "server-only";

import { readAuthenticatedImage, readPendingPhoto, uploadPublicId } from "@/lib/cloudinary/assets";
import { readOwnedChat, readOwnedPhoto, readSavedBrief, saveStudioBrief } from "@/lib/data/studio/write";
import type { StudioSubmission } from "./uploads";

export async function saveVerifiedBrief(userId: string, submission: StudioSubmission, limit: number) {
  const { chatId, photo } = submission;
  const publicId = photo.kind === "upload" ? uploadPublicId(userId, photo.id) : undefined;
  const replay = await readSavedBrief(userId, submission, publicId);
  if (replay) return replay;
  if (chatId && !(await readOwnedChat(userId, chatId))) return { status: "missing" } as const;

  if (photo.kind === "upload") {
    const verified = await readPendingPhoto(userId, photo.id);
    return verified ? saveStudioBrief(userId, submission, verified, limit) : { status: "missing" } as const;
  }

  const existing = chatId ? await readOwnedPhoto(userId, chatId, photo.id) : null;
  const verified = existing ? await readAuthenticatedImage(existing.publicId) : null;
  if (!existing || !verified || existing.cloudinaryAssetId !== verified.cloudinaryAssetId) {
    return { status: "missing" } as const;
  }
  return saveStudioBrief(userId, submission, verified, limit);
}
