import "server-only";

import { randomUUID } from "node:crypto";
import type { Scalars } from "@prisma/orm-postgres/family-contract/types";
import type { Models } from "@/prisma/contract.d";
import { db } from "@/prisma/db";
import { studioPayerId, type StudioScope } from "@/lib/studio/scope";
import type { StudioSubmission } from "@/lib/studio/uploads";
import { defaultVariationCount, variationSlots } from "@/lib/studio/variations";
import { GenerationLimitError, isUniqueViolation, queueVariations, readOwnedVariations } from "./generations";
import { messageTime, sidebarDate } from "./history";
import { lockStudioActor } from "../deletion-state";
import { chatScope, lockStudioChat, readOwnedChat } from "./scope";

type VerifiedPhoto = Pick<Scalars<Models.public_Asset>, "cloudinaryAssetId" | "publicId" | "width" | "height" | "bytes" | "format">;

export async function readOwnedPhoto(scope: StudioScope, chatId: string, id: string) {
  if (!await readOwnedChat(scope, chatId)) return null;
  return db.orm.public.Asset.where({ chatId, id, kind: "upload" }).first();
}

export async function readSavedBrief(scope: StudioScope, submission: StudioSubmission, publicId: string | undefined) {
  const { Message, Asset } = db.orm.public;
  const message = await Message.where({ userId: scope.userId, idempotencyKey: submission.requestId }).first();
  if (!message) return null;
  const chat = await readOwnedChat(scope, message.chatId);
  if (!chat) return { status: "missing" } as const;
  if (submission.chatId && !await readOwnedChat(scope, submission.chatId)) return { status: "missing" } as const;
  if (message.text !== submission.prompt || (submission.chatId && message.chatId !== submission.chatId) || !message.photoAssetId) {
    return { status: "conflict" } as const;
  }
  const photo = await Asset.where({ chatId: chat.id, id: message.photoAssetId, kind: "upload" }).first();
  if (!photo || (submission.photo.kind === "saved" ? photo.id !== submission.photo.id : photo.publicId !== publicId)) {
    return { status: "conflict" } as const;
  }
  const generation = await readOwnedVariations(scope, message.id);
  if (generation && generation.variations.length !== (submission.variationCount ?? defaultVariationCount)) return { status: "conflict" } as const;
  return {
    status: "saved",
    jobs: generation?.jobs ?? [],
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

export async function saveStudioBrief(scope: StudioScope, submission: StudioSubmission, photo: VerifiedPhoto, limit: number) {
  const { userId, organizationId } = scope;
  try {
    const result = await db.transaction(async tx => {
      const { User, Chat, Asset, Message } = tx.orm.public;
      if (submission.chatId) {
        if (!await lockStudioChat(tx, scope, submission.chatId)) return "missing";
      } else if (!await lockStudioActor(tx, userId)) return "missing";
      const replay = await Message.where({ userId, idempotencyKey: submission.requestId }).first();
      if (replay) return "replay";

      const existingChat = submission.chatId
        ? await readOwnedChat(scope, submission.chatId, tx)
        : null;
      if (submission.chatId && !existingChat) return "missing";
      const existingPhoto = await Asset.where({ kind: "upload", cloudinaryAssetId: photo.cloudinaryAssetId }).select("id", "chatId").first();
      if (existingPhoto && existingPhoto.chatId !== existingChat?.id) return "missing";
      if (submission.photo.kind === "saved" && existingPhoto?.id !== submission.photo.id) return "missing";

      const now = new Date();
      const chatId = existingChat?.id ?? randomUUID();
      if (existingChat) {
        await Chat.where({ ...chatScope(scope), id: chatId }).update({ lastActivityAt: now });
      }
      await User.upsert({ create: { id: userId }, update: { id: userId } });
      if (!existingChat) {
        await Chat.create({ id: chatId, userId, organizationId, title: submission.prompt.slice(0, 32), createdAt: now,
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
      await queueVariations(tx, { userId, payerId: studioPayerId(scope), chatId, messageId, sourceAssetId: photoId, providerInput: submission.prompt },
        now, limit, variationSlots.slice(0, submission.variationCount ?? defaultVariationCount), 1);
      return "created";
    });
    if (result === "missing") return { status: "missing" } as const;
  } catch (error) {
    if (!isUniqueViolation(error) && !(error instanceof GenerationLimitError)) throw error;
    const replay = await readSavedBrief(scope, submission, photo.publicId);
    if (replay) return replay;
    throw error;
  }
  const saved = await readSavedBrief(scope, submission, photo.publicId);
  if (!saved) throw new Error("Saved Studio message could not be read.");
  return saved;
}
