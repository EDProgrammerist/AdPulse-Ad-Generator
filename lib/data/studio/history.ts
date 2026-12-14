import "server-only";

import type { Scalars } from "@prisma/orm-postgres/family-contract/types";
import type { Models } from "@/prisma/contract.d";
import { db } from "@/prisma/db";
import { readAuthorNames, unnamedTeammate } from "@/lib/studio/authors";
import { studioContextKey, type StudioScope } from "@/lib/studio/scope";
import { savedImagePath } from "@/lib/studio/uploads";
import { readAttempt, variationSnapshot } from "./generations";
import { editSnapshot } from "./edits";
import { chatScope, listStudioChats, readOwnedChat } from "./scope";
import type { Chat as StudioChat, Message as StudioMessage, ProductPhoto } from "./types";

type AssetRow = Scalars<Models.public_Asset>;
type GenerationRow = Scalars<Models.public_Generation>;

export const sidebarDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
export const messageTime = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });

function productPhoto(asset: AssetRow, context: string): ProductPhoto {
  return {
    id: asset.id,
    src: savedImagePath(asset.id, context),
    name: "Product photo",
    alt: "Uploaded product photo",
  };
}

function generationMessages(jobs: GenerationRow[], results: ReadonlyMap<string | null, AssetRow>, photo: ProductPhoto, context: string) {
  const groups = Object.groupBy(jobs, job => job.status);
  return Object.values(groups).flatMap((group): StudioMessage[] => {
    const [job] = group;
    const brief = { prompt: job.providerInput, photo };
    const message = { id: job.id, role: "assistant" as const, time: messageTime.format(job.createdAt), text: "" };
    const base = { id: job.id, brief };
    if (job.status !== "succeeded") {
      return [{ ...message, text: job.error ?? "", generation: { ...base, status: job.status } }];
    }

    const variations = group.flatMap(attempt => {
      const asset = results.get(attempt.id);
      return asset ? [asset] : [];
    }).map((asset, index) => {
      const label = `Ad concept ${index + 1}`;
      return { id: asset.id, src: savedImagePath(asset.id, context), label, alt: label };
    });
    return variations.length ? [{ ...message, generation: { ...base, status: "succeeded", variations } }] : [];
  });
}

export async function readStudioChats(scope: StudioScope): Promise<StudioChat[]> {
  const { userId, organizationId } = scope;
  const context = studioContextKey(scope);
  const { Message, Asset, Generation } = db.orm.public;
  const recent = await listStudioChats(scope, db).all();
  const pending = organizationId === null && scope.historyLimit !== undefined
    ? await db.orm.public.Chat.where(chatScope(scope)).where(chat => chat.deletionRequestedAt.isNotNull()).all() : [];
  const chats = [...recent, ...pending.filter(chat => !recent.some(item => item.id === chat.id))];
  if (!chats.length) return [];

  const chatIds = chats.map(chat => chat.id);
  const [messages, assets, generations] = await Promise.all([
    Message.where(message => message.chatId.in(chatIds)).orderBy([message => message.createdAt.asc(), message => message.id.asc()]).all(),
    Asset.where(asset => asset.chatId.in(chatIds)).orderBy([asset => asset.createdAt.asc(), asset => asset.id.asc()]).all(),
    Generation.where(job => job.chatId.in(chatIds)).orderBy([job => job.createdAt.asc(), job => job.id.asc()]).all(),
  ]);

  const authors = organizationId
    ? await readAuthorNames([...new Set(messages.filter(message => message.role === "user" && message.userId !== userId).map(message => message.userId))])
    : new Map<string, string>();
  const assetsByChat = Object.groupBy(assets, asset => asset.chatId);
  const messagesByChat = Object.groupBy(messages, message => message.chatId);
  const jobsByMessage = Object.groupBy(generations, job => job.messageId ?? "");
  return chats.map(chat => {
    const chatAssets = assetsByChat[chat.id] ?? [];
    const photos = new Map(chatAssets.filter(asset => asset.kind === "upload").map(asset => [asset.id, productPhoto(asset, context)]));
    const results = new Map(chatAssets.filter(asset => asset.kind === "result").map(asset => [asset.generationId, asset]));
    const rows = messagesByChat[chat.id] ?? [];
    const latestPhotoId = rows.findLast(message => message.photoAssetId)?.photoAssetId;
    const photo = photos.get(latestPhotoId ?? "") ?? Array.from(photos.values()).at(-1);
    const attachedReplies = new Set<string>();
    const transcript = rows.flatMap((message, index): StudioMessage[] => {
      if (attachedReplies.has(message.id)) return [];
      const jobs = jobsByMessage[message.id] ?? [];
      const author = message.role === "user" && organizationId
        ? (message.userId === userId ? "You" : authors.get(message.userId) ?? unnamedTeammate(organizationId, message.userId))
        : undefined;
      const entry = { id: message.id, role: message.role, author, text: message.text ?? "", time: messageTime.format(message.createdAt),
        photo: photos.get(message.photoAssetId ?? ""), variations: variationSnapshot(jobs, results) };
      const edit = editSnapshot(jobs, results, chat.selectedAssetId);
      if (edit) return [{ ...entry, edit }];
      const sourcePhoto = photos.get(message.photoAssetId ?? "") ?? photo;
      if (!sourcePhoto) return [entry];

      const cards = generationMessages(jobs.filter(job => !readAttempt(job)), results, sourcePhoto, context);
      const reply = rows[index + 1];
      const result = cards.find(card => card.generation?.status === "succeeded");
      if (result && reply?.role === "assistant") {
        attachedReplies.add(reply.id);
        return [entry, ...cards.map(card => card === result ? { ...card, text: reply.text ?? "" } : card)];
      }
      return [entry, ...cards];
    });
    return { id: chat.id, title: chat.title, time: sidebarDate.format(chat.lastActivityAt), photo, deletionPending: Boolean(chat.deletionRequestedAt),
      selectedAssetId: chat.selectedAssetId ?? undefined, messages: transcript };
  });
}

export async function readStudioAsset(scope: StudioScope, id: string) {
  const { Asset } = db.orm.public;
  const reference = await Asset.where({ id }).select("chatId").first();
  if (!reference || !await readOwnedChat(scope, reference.chatId)) return null;
  return Asset.where({ id, chatId: reference.chatId }).select("id", "publicId", "format", "bytes", "kind", "width", "height").first();
}
