import "server-only";

import { generationPublicId } from "@/lib/cloudinary/generation";
import { db } from "@/prisma/db";
import { accountDeletionId, lockDeletionKey } from "./deletion-state";
import type { Transaction } from "./studio/generations";
import { readOwnedChat } from "./studio/scope";

export type AdminTeam = { id: string; name: string; otherAdminIds: string[] };
export type DeletionImage = { publicId: string; assetId: string | null };

export function beginAccountDeletion(userId: string, teams: readonly AdminTeam[]) {
  const id = accountDeletionId(userId);
  return db.transaction(async tx => {
    for (const teamId of [...new Set(teams.map(team => team.id))].sort()) await lockDeletionKey(tx, `team-deletion:${teamId}`);
    await lockDeletionKey(tx, id);
    const state = await tx.orm.public.AccountDeletion.where({ id }).first();
    if (state?.expiresAt) return { status: "complete" } as const;

    for (const team of teams) {
      const otherAdminKeys = team.otherAdminIds.map(accountDeletionId);
      const pending = otherAdminKeys.length ? await tx.orm.public.AccountDeletion.where(row => row.id.in(otherAdminKeys)).all() : [];
      if (otherAdminKeys.every(key => pending.some(row => row.id === key))) {
        return { status: "blocked", team: team.name } as const;
      }
    }
    if (!state) await tx.orm.public.AccountDeletion.create({ id, databasePurgedAt: null, expiresAt: null });
    return { status: "ready", databasePurged: Boolean(state?.databasePurgedAt) } as const;
  });
}

function personalChats(tx: Pick<Transaction, "orm">, userId: string) {
  return tx.orm.public.Chat.where({ userId, organizationId: null });
}

export function nextPersonalChat(userId: string) {
  return personalChats(db, userId).orderBy(chat => chat.id.asc()).select("id").first();
}

export async function activePersonalUploadUntil(userId: string) {
  const { personalUploadExpiresAt } = await db.orm.public.User.where({ id: userId }).first() ?? {};
  return personalUploadExpiresAt && personalUploadExpiresAt > new Date() ? personalUploadExpiresAt : null;
}

export function prepareChatDeletion(userId: string, chatId: string, historyLimit: number | undefined) {
  return db.transaction(async tx => {
    await lockDeletionKey(tx, accountDeletionId(userId));
    const chats = personalChats(tx, userId).where({ id: chatId });
    const chat = await chats.first();
    if (!chat) return "missing";
    if (!chat.deletionRequestedAt) {
      if (historyLimit !== undefined && !await readOwnedChat({ userId, organizationId: null, historyLimit }, chatId, tx)) return "missing";
      await chats.update({ deletionRequestedAt: new Date() });
    }
    const jobs = await tx.orm.public.Generation.where({ chatId }).select("id", "status", "providerWriteUntil").all();
    const now = new Date();
    if (jobs.some(job => job.status === "queued" || job.status === "running" || (job.providerWriteUntil && job.providerWriteUntil > now))) {
      return "generating";
    }
    const assets = await tx.orm.public.Asset.where({ chatId }).select("publicId", "cloudinaryAssetId").all();
    if (assets.some(asset => asset.publicId.startsWith("uploads/"))) {
      const user = await tx.orm.public.User.where({ id: userId }).first();
      if (user?.personalUploadExpiresAt && user.personalUploadExpiresAt > now) return "uploading";
    }
    const images = new Map(jobs.map(job => [generationPublicId(job.id), null] as [string, string | null]));
    for (const asset of assets) images.set(asset.publicId, asset.cloudinaryAssetId);
    await recordImages(tx, chatId, Array.from(images, ([publicId, assetId]) => ({ publicId, assetId })));
    return "ready";
  });
}

async function recordImages(tx: Transaction, target: string, images: readonly DeletionImage[]) {
  if (!images.length) return;
  await tx.execute(db.raw.sql`
    INSERT INTO "DeletionImage" ("target", "publicId", "assetId")
    SELECT ${target}, image."publicId", image."assetId"
    FROM jsonb_to_recordset(${JSON.stringify(images)}::jsonb) AS image("publicId" text, "assetId" text)
    ON CONFLICT ("target", "publicId") DO NOTHING
  `.affectedCount().build());
}

export function recordAccountImages(userId: string, images: readonly DeletionImage[]) {
  const id = accountDeletionId(userId);
  return db.transaction(async tx => {
    await lockDeletionKey(tx, id);
    const state = await tx.orm.public.AccountDeletion.where({ id }).first();
    if (!state || state.databasePurgedAt) return;
    await recordImages(tx, id, images);
  });
}

export function pendingImages(target: string, limit: number) {
  return db.orm.public.DeletionImage.where({ target, removedAt: null }).orderBy(image => image.publicId.asc()).limit(limit).all();
}

export async function saveDeletionAssetId(target: string, publicId: string, assetId: string) {
  const images = db.orm.public.DeletionImage.where({ target, publicId });
  await images.where({ assetId: null, removedAt: null }).updateAndCount({ assetId });
  return (await images.first())?.assetId === assetId;
}

export function markImageRemoved(target: string, publicId: string, assetId: string | null) {
  return db.orm.public.DeletionImage.where({ target, publicId, assetId, removedAt: null }).updateAndCount({ removedAt: new Date() });
}

export function purgePersonalChat(userId: string, chatId: string) {
  return db.transaction(async tx => {
    await lockDeletionKey(tx, accountDeletionId(userId));
    if (await tx.orm.public.DeletionImage.where({ target: chatId, removedAt: null }).first()) return false;

    // NO ACTION references are checked at the end of the statement, after the whole graph is gone.
    await tx.execute(db.raw.sql`
      WITH owned_chat AS (
        SELECT "id" FROM "Chat" WHERE "id" = ${chatId}::uuid AND "userId" = ${userId}
          AND "organizationId" IS NULL AND "deletionRequestedAt" IS NOT NULL
      ), removed_messages AS (
        DELETE FROM "Message" WHERE "chatId" IN (SELECT "id" FROM owned_chat)
      ), removed_assets AS (
        DELETE FROM "Asset" WHERE "chatId" IN (SELECT "id" FROM owned_chat)
      ), removed_jobs AS (
        DELETE FROM "Generation" WHERE "chatId" IN (SELECT "id" FROM owned_chat)
      )
      DELETE FROM "Chat" WHERE "id" IN (SELECT "id" FROM owned_chat)
    `.affectedCount().build());
    await tx.execute(db.raw.sql`DELETE FROM "DeletionImage" WHERE "target" = ${chatId}`.affectedCount().build());
    return true;
  });
}

export async function hasLegacyPersonalWork(userId: string) {
  const result = await db.execute(db.raw.sql`
    SELECT 1 FROM "Generation" AS job JOIN "CreditEntry" AS charge
      ON charge."generationId" = job."id" AND charge."kind" = 'charge'
    WHERE charge."payerId" = ${userId} AND job."status" IN ('queued', 'running') LIMIT 1
  `.affectedCount().build());
  return result.affectedRows > 0;
}

export function purgePersonalAccount(userId: string) {
  const id = accountDeletionId(userId);
  return db.transaction(async tx => {
    await lockDeletionKey(tx, id);
    const state = await tx.orm.public.AccountDeletion.where({ id }).first();
    if (!state) return false;
    if (state.databasePurgedAt) return true;
    if (await personalChats(tx, userId).first() || await tx.orm.public.DeletionImage.where({ target: id, removedAt: null }).first()) return false;
    await tx.execute(db.raw.sql`DELETE FROM "CreditEntry" WHERE "payerId" = ${userId}`.affectedCount().build());
    await tx.execute(db.raw.sql`DELETE FROM "MonthlyUsage" WHERE "payerId" = ${userId}`.affectedCount().build());
    await tx.execute(db.raw.sql`UPDATE "Chat" SET "userId" = NULL WHERE "userId" = ${userId} AND "organizationId" IS NOT NULL`.affectedCount().build());
    await tx.execute(db.raw.sql`DELETE FROM "User" WHERE "id" = ${userId}`.affectedCount().build());
    await tx.execute(db.raw.sql`DELETE FROM "DeletionImage" WHERE "target" = ${id}`.affectedCount().build());
    await tx.orm.public.AccountDeletion.where({ id }).update({ databasePurgedAt: new Date() });
    return true;
  });
}

export async function recordClerkDeletion(userId: string) {
  const expiresAt = new Date(Date.now() + 5 * 60_000);
  await db.transaction(async tx => {
    await tx.orm.public.AccountDeletion.where({ id: accountDeletionId(userId), expiresAt: null }).updateAndCount({ expiresAt });
    await tx.execute(db.raw.sql`DELETE FROM "AccountDeletion" WHERE "expiresAt" < now()`.affectedCount().build());
  });
}
