import { randomUUID } from "node:crypto";
import { editDetails, type EditAction, type EditStatus, type EditSubmission } from "@/lib/actions/ad-edits";
import { studioPayerId, type StudioScope } from "@/lib/studio/scope";
import { db } from "@/prisma/db";
import { attemptSnapshot, editAttemptKey, queueGenerationAttempts, readEditAttempt,
  type GenerationRow, type Transaction } from "./generations";
import { chatScope, lockStudioChat, readMessageChat } from "./scope";

async function hasActiveEdit(tx: Transaction, chatId: string, sourceAssetId: string, action: EditAction) {
  return Boolean(await tx.orm.public.Generation.where({ chatId, sourceAssetId, action })
    .where(job => job.status.in(["queued", "running"])).first());
}

export function saveEdit(scope: StudioScope, submission: EditSubmission, limit: number) {
  const { userId } = scope;
  const { chatId, sourceAssetId, action, prompt, requestId } = submission;
  return db.transaction(async tx => {
    const { Asset, Chat, Message, User } = tx.orm.public;
    if (!await lockStudioChat(tx, scope, chatId)) return { status: "missing" } as const;
    if (!await Asset.where({ chatId, id: sourceAssetId, kind: "result" }).first()) return { status: "missing" } as const;
    const replay = await Message.where({ userId, idempotencyKey: `edit:${requestId}` }).first();
    if (replay) {
      if (replay.chatId !== chatId && !await Chat.where({ ...chatScope(scope), id: replay.chatId }).first()) {
        return { status: "missing" } as const;
      }
      if (replay.chatId !== chatId || replay.sourceAssetId !== sourceAssetId || replay.action !== action || replay.text !== prompt) {
        return { status: "conflict" } as const;
      }
      return { status: "saved", messageId: replay.id, createdAt: replay.createdAt } as const;
    }
    if (await hasActiveEdit(tx, chatId, sourceAssetId, action)) return { status: "active" } as const;

    const id = randomUUID();
    const now = new Date();
    await User.upsert({ create: { id: userId }, update: { id: userId } });
    await Message.create({ id, userId, chatId, sourceAssetId, photoAssetId: null, role: "user", action,
      text: prompt, idempotencyKey: `edit:${requestId}`, createdAt: now });
    await Chat.where({ ...chatScope(scope), id: chatId }).update({ lastActivityAt: now });
    await Chat.where({ ...chatScope(scope), id: chatId, selectedAssetId: null }).updateAndCount({ selectedAssetId: sourceAssetId });
    await queueGenerationAttempts(tx, { userId, payerId: studioPayerId(scope), chatId, messageId: id, sourceAssetId, action,
      providerInput: `Edit reference image [1]. ${editDetails[action].instruction}\n\n${prompt}` }, now, limit, [editAttemptKey(id, 1)]);
    return { status: "saved", messageId: id, createdAt: now } as const;
  });
}

export function editSnapshot(jobs: readonly GenerationRow[], assets: ReadonlyMap<string | null, { id: string }>,
  selectedAssetId: string | null): EditStatus | undefined {
  let latest: EditStatus | undefined;
  for (const job of jobs) {
    const identity = readEditAttempt(job);
    if (!identity || (latest?.attempt.attempt ?? 0) >= identity.attempt) continue;
    const attempt = attemptSnapshot(job, 1, identity.attempt, assets.get(job.id)?.id);
    if (attempt) latest = { action: identity.action, sourceAssetId: job.sourceAssetId, selectedAssetId, attempt };
  }
  return latest;
}

export async function readOwnedEdit(scope: StudioScope, messageId: string) {
  const { Asset, Generation } = db.orm.public;
  const chat = await readMessageChat(scope, messageId);
  if (!chat) return null;
  const jobs = (await Generation.where({ chatId: chat.id, messageId }).all()).filter(readEditAttempt);
  if (!jobs.length) return null;
  const ids = jobs.filter(job => job.status === "succeeded").map(job => job.id);
  const assets = ids.length ? await Asset.where({ chatId: chat.id, kind: "result" })
    .where(asset => asset.generationId.in(ids)).select("generationId", "id").all() : [];
  const edit = editSnapshot(jobs, new Map(assets.map(asset => [asset.generationId, asset])), chat.selectedAssetId);
  return edit ? { edit, jobs } : null;
}

export async function retryEdit(scope: StudioScope, job: GenerationRow, limit: number) {
  const { userId } = scope;
  const identity = readEditAttempt(job);
  if (!identity) return { status: "missing" } as const;
  if (job.status !== "failed") return { status: "conflict" } as const;
  const { chatId, sourceAssetId, providerInput } = job;
  const { action, messageId, attempt } = identity;
  const idempotencyKey = editAttemptKey(messageId, attempt + 1);
  return db.transaction(async tx => {
    if (!await lockStudioChat(tx, scope, chatId)) return { status: "missing" } as const;
    const { Generation, User } = tx.orm.public;
    if (await Generation.where({ chatId, idempotencyKey }).first()) return { status: "saved", messageId } as const;
    if (await hasActiveEdit(tx, chatId, sourceAssetId, action)) return { status: "active" } as const;
    await User.upsert({ create: { id: userId }, update: { id: userId } });
    await queueGenerationAttempts(tx, { userId, payerId: studioPayerId(scope), chatId, messageId, sourceAssetId, action, providerInput },
      new Date(), limit, [idempotencyKey]);
    return { status: "saved", messageId } as const;
  });
}

export async function selectStudioAsset(scope: StudioScope, chatId: string, assetId: string) {
  return db.transaction(async tx => {
    const { Asset, Chat } = tx.orm.public;
    if (!await lockStudioChat(tx, scope, chatId) || !await Asset.where({ chatId, id: assetId, kind: "result" }).first()) return false;
    return Boolean(await Chat.where({ ...chatScope(scope), id: chatId }).updateAndCount({ selectedAssetId: assetId }));
  });
}
