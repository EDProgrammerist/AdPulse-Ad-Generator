import "server-only";

import { readAuthenticatedImage, readPendingPhoto, uploadPublicId } from "@/lib/cloudinary/assets";
import { GenerationLimitError } from "@/lib/data/studio/generations";
import { readOwnedChat } from "@/lib/data/studio/scope";
import { readOwnedPhoto, readSavedBrief, saveStudioBrief } from "@/lib/data/studio/write";
import type { StudioScope } from "./scope";
import type { StudioSubmission } from "./uploads";
import { defaultVariationCount, type VariationCount } from "./variations";

export async function saveVerifiedBrief(scope: StudioScope, submission: StudioSubmission, limit: number, maxVariations: VariationCount) {
  const { chatId, photo } = submission;
  const publicId = photo.kind === "upload" ? uploadPublicId(scope, photo.id) : undefined;
  const replay = await readSavedBrief(scope, submission, publicId);
  if (replay) return replay;
  if (chatId && !(await readOwnedChat(scope, chatId))) return { status: "missing" } as const;
  if (limit === 0) throw new GenerationLimitError();
  if ((submission.variationCount ?? defaultVariationCount) > maxVariations) return { status: "variationLimit" } as const;

  if (photo.kind === "upload") {
    const verified = await readPendingPhoto(scope, photo.id);
    return verified ? saveStudioBrief(scope, submission, verified, limit) : { status: "missing" } as const;
  }

  const existing = chatId ? await readOwnedPhoto(scope, chatId, photo.id) : null;
  const verified = existing ? await readAuthenticatedImage(existing.publicId) : null;
  if (!existing || !verified || existing.cloudinaryAssetId !== verified.cloudinaryAssetId) {
    return { status: "missing" } as const;
  }
  return saveStudioBrief(scope, submission, verified, limit);
}
