import { randomUUID } from "node:crypto";
import { editDetails, type EditAction, type EditStatus, type EditSubmission } from "@/lib/actions/ad-edits";
import { db } from "@/prisma/db";
import { attemptSnapshot, editAttemptKey, queueGenerationAttempts, readEditAttempt,
  type GenerationRow, type Transaction } from "./generations";

async function lockChat(tx: Transaction, userId: string, chatId: string) {
  const lock = await tx.execute(db.raw.sql`
    UPDATE "Chat" SET "lastActivityAt" = "lastActivityAt" WHERE "userId" = ${userId} AND "id" = ${chatId}::uuid
  `.affectedCount().build());
  return lock.affectedRows === 1;
}

async function hasActiveEdit(tx: Transaction, userId: string, chatId: string, sourceAssetId: string, action: EditAction) {
  return Boolean(await tx.orm.public.Generation.where({ userId, chatId, sourceAssetId, action })
    .where(job => job.status.in(["queued", "running"])).first());
}

export function saveEdit(userId: string, submission: EditSubmission, limit: number) {
  const { chatId, sourceAssetId, action, prompt, requestId } = submission;
  return db.transaction(async tx => {
    const { Asset, Chat, Message } = tx.orm.public;
    if (!await lockChat(tx, userId, chatId)) return { status: "missing" } as const;
    const replay = await Message.where({ userId, idempotencyKey: `edit:${requestId}` }).first();
    if (replay) {
      if (replay.chatId !== chatId || replay.sourceAssetId !== sourceAssetId || replay.action !== action || replay.text !== prompt) {
        return { status: "conflict" } as const;
      }
      return { status: "saved", messageId: replay.id, createdAt: replay.createdAt } as const;
    }
    if (!await Asset.where({ userId, chatId, id: sourceAssetId, kind: "result" }).first()) return { status: "missing" } as const;
    if (await hasActiveEdit(tx, userId, chatId, sourceAssetId, action)) return { status: "active" } as const;

    const id = randomUUID();
    const now = new Date();
    await Message.create({ id, userId, chatId, sourceAssetId, photoAssetId: null, role: "user", action,
      text: prompt, idempotencyKey: `edit:${requestId}`, createdAt: now });
    await Chat.where({ userId, id: chatId }).update({ lastActivityAt: now });
    await Chat.where({ userId, id: chatId, selectedAssetId: null }).updateAndCount({ selectedAssetId: sourceAssetId });
    await queueGenerationAttempts(tx, { userId, chatId, messageId: id, sourceAssetId, action,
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

export async function readOwnedEdit(userId: string, messageId: string) {
  const { Asset, Chat, Generation } = db.orm.public;
  const jobs = (await Generation.where({ userId, messageId }).all()).filter(readEditAttempt);
  if (!jobs.length) return null;
  const { chatId } = jobs[0];
  const ids = jobs.filter(job => job.status === "succeeded").map(job => job.id);
  const assets = ids.length ? await Asset.where({ userId, chatId, kind: "result" })
    .where(asset => asset.generationId.in(ids)).select("generationId", "id").all() : [];
  const chat = await Chat.where({ userId, id: chatId }).first();
  const edit = chat && editSnapshot(jobs, new Map(assets.map(asset => [asset.generationId, asset])), chat.selectedAssetId);
  return edit ? { edit, jobs } : null;
}

export async function retryEdit(userId: string, job: GenerationRow, limit: number) {
  const identity = readEditAttempt(job);
  if (!identity) return { status: "missing" } as const;
  if (job.status !== "failed") return { status: "conflict" } as const;
  const { chatId, sourceAssetId, providerInput } = job;
  const { action, messageId, attempt } = identity;
  const idempotencyKey = editAttemptKey(messageId, attempt + 1);
  return db.transaction(async tx => {
    if (!await lockChat(tx, userId, chatId)) return { status: "missing" } as const;
    if (await tx.orm.public.Generation.where({ userId, idempotencyKey }).first()) return { status: "saved", messageId } as const;
    if (await hasActiveEdit(tx, userId, chatId, sourceAssetId, action)) return { status: "active" } as const;
    await queueGenerationAttempts(tx, { userId, chatId, messageId, sourceAssetId, action, providerInput },
      new Date(), limit, [idempotencyKey]);
    return { status: "saved", messageId } as const;
  });
}

export async function selectStudioAsset(userId: string, chatId: string, assetId: string) {
  const { Asset, Chat } = db.orm.public;
  if (!await Asset.where({ userId, chatId, id: assetId, kind: "result" }).first()) return false;
  return Boolean(await Chat.where({ userId, id: chatId }).updateAndCount({ selectedAssetId: assetId }));
}
