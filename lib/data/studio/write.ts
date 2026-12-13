import "server-only";

import { randomUUID } from "node:crypto";
import type { Scalars } from "@prisma/orm-postgres/family-contract/types";
import type { Models } from "@/prisma/contract.d";
import { db } from "@/prisma/db";
import type { StudioSubmission } from "@/lib/studio/uploads";
import { variationSlots } from "@/lib/studio/variations";
import { GenerationLimitError, isUniqueViolation, queueVariations, readOwnedVariations } from "./generations";
import { messageTime, sidebarDate } from "./history";

type VerifiedPhoto = Pick<Scalars<Models.public_Asset>, "cloudinaryAssetId" | "publicId" | "width" | "height" | "bytes" | "format">;

export function readOwnedChat(userId: string, id: string) {
  return db.orm.public.Chat.where({ userId, id }).first();
}

export function readOwnedPhoto(userId: string, chatId: string, id: string) {
  return db.orm.public.Asset.where({ userId, chatId, id, kind: "upload" }).first();
}

export async function readSavedBrief(userId: string, submission: StudioSubmission, publicId: string | undefined) {
  const { Message, Chat, Asset } = db.orm.public;
  const message = await Message.where({ userId, idempotencyKey: submission.requestId }).first();
  if (!message) return null;
  if (message.text !== submission.prompt || (submission.chatId && message.chatId !== submission.chatId) || !message.photoAssetId) {
    return { status: "conflict" } as const;
  }
  const [chat, photo] = await Promise.all([
    Chat.where({ userId, id: message.chatId }).first(),
    Asset.where({ userId, chatId: message.chatId, id: message.photoAssetId, kind: "upload" }).first(),
  ]);
  if (!chat || !photo || (submission.photo.kind === "saved" ? photo.id !== submission.photo.id : photo.publicId !== publicId)) {
    return { status: "conflict" } as const;
  }
  const generation = await readOwnedVariations(userId, message.id);
  return {
    status: "saved",
    data: {
      chatId: chat.id,
      title: chat.title,
      chatTime: sidebarDate.format(chat.lastActivityAt),
      messageId: message.id,
      messageTime: messageTime.format(message.createdAt),
      photoId: photo.id,
      variations: generation?.variations,
    },
  } as const;
}

export async function saveStudioBrief(userId: string, submission: StudioSubmission, photo: VerifiedPhoto, limit: number) {
  try {
    const result = await db.transaction(async tx => {
      const { User, Chat, Asset, Message } = tx.orm.public;
      await User.upsert({ create: { id: userId }, update: { id: userId } });
      const replay = await Message.where({ userId, idempotencyKey: submission.requestId }).first();
      if (replay) return "replay";

      const existingChat = submission.chatId
        ? await Chat.where({ userId, id: submission.chatId }).first()
        : null;
      if (submission.chatId && !existingChat) return "missing";
      const existingPhoto = await Asset.where({ userId, kind: "upload", cloudinaryAssetId: photo.cloudinaryAssetId }).first();
      if (existingPhoto && existingPhoto.chatId !== existingChat?.id) return "missing";
      if (submission.photo.kind === "saved" && existingPhoto?.id !== submission.photo.id) return "missing";

      const now = new Date();
      const chatId = existingChat?.id ?? randomUUID();
      if (existingChat) {
        await Chat.where({ userId, id: chatId }).update({ lastActivityAt: now });
      } else {
        await Chat.create({ id: chatId, userId, title: submission.prompt.slice(0, 32), createdAt: now,
          lastActivityAt: now, selectedAssetId: null });
      }
      const photoId = existingPhoto?.id ?? randomUUID();
      if (!existingPhoto) {
        await Asset.create({ id: photoId, userId, chatId, kind: "upload", parentId: null, generationId: null,
          cloudinaryAssetId: photo.cloudinaryAssetId, publicId: photo.publicId, width: photo.width,
          height: photo.height, bytes: photo.bytes, format: photo.format, headline: null, createdAt: now });
      }
      const messageId = randomUUID();
      await Message.create({ id: messageId, userId, chatId, photoAssetId: photoId, sourceAssetId: null,
        role: "user", action: "generate", text: submission.prompt, idempotencyKey: submission.requestId, createdAt: now });
      await queueVariations(tx, { userId, chatId, messageId, sourceAssetId: photoId, providerInput: submission.prompt },
        now, limit, variationSlots, 1);
      return "created";
    });
    if (result === "missing") return { status: "missing" } as const;
  } catch (error) {
    if (!isUniqueViolation(error) && !(error instanceof GenerationLimitError)) throw error;
    const replay = await readSavedBrief(userId, submission, photo.publicId);
    if (replay) return replay;
    throw error;
  }
  const saved = await readSavedBrief(userId, submission, photo.publicId);
  if (!saved) throw new Error("Saved Studio message could not be read.");
  return saved;
}
