import { randomUUID } from "node:crypto";
import type { Scalars } from "@prisma/orm-postgres/family-contract/types";
import type { Models } from "@/prisma/contract.d";
import { db } from "@/prisma/db";
import { studioVariations, type StudioVariation, type VariationSlot } from "@/lib/studio/variations";
import { isEditAction } from "@/lib/actions/ad-edits";
import { studioPayerId, type StudioScope } from "@/lib/studio/scope";
import { lockStudioChat, readMessageChat, readOwnedChat } from "./scope";

export type GenerationRow = Scalars<Models.public_Generation>;
type AssetRow = Scalars<Models.public_Asset>;
export type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type GenerationSource = Pick<GenerationRow, "userId" | "chatId" | "sourceAssetId" | "providerInput" | "messageId"> & { payerId: string };

export class GenerationLimitError extends Error {}

export function isUniqueViolation(error: unknown) {
  return error instanceof Error && "sqlState" in error && error.sqlState === "23505";
}

function attemptKey(messageId: string, slot: VariationSlot, attempt: number) {
  return `generate:${messageId}:${slot}:${attempt}`;
}

export function editAttemptKey(messageId: string, attempt: number) {
  return `edit:${messageId}:${attempt}`;
}

export function readEditAttempt(job: GenerationRow) {
  const match = /^edit:([^:]+):([1-9]\d*)$/.exec(job.idempotencyKey);
  if (!match || !isEditAction(job.action) || job.messageId !== match[1]) return null;
  return { messageId: match[1], attempt: Number(match[2]), action: job.action };
}

export function studioAttempt(job: GenerationRow) {
  return readAttempt(job) ?? readEditAttempt(job) ?? (job.action === "fill" && job.messageId === null);
}

export function readAttempt(job: GenerationRow) {
  const match = /^generate:([^:]+):([1-4]):([1-9]\d*)$/.exec(job.idempotencyKey);
  if (!match || job.action !== "generate" || job.messageId !== match[1]) return null;
  const slot = Number(match[2]) as VariationSlot;
  return { slot, attempt: Number(match[3]), messageId: match[1] } as const;
}

export function variationSnapshot(jobs: GenerationRow[], assets: ReadonlyMap<string | null, Pick<AssetRow, "id">>) {
  const latest = new Map<VariationSlot, StudioVariation>();
  for (const job of jobs) {
    const identity = readAttempt(job);
    if (!identity || (latest.get(identity.slot)?.attempt ?? 0) >= identity.attempt) continue;
    const snapshot = attemptSnapshot(job, identity.slot, identity.attempt, assets.get(job.id)?.id);
    if (snapshot) latest.set(identity.slot, snapshot);
  }
  return studioVariations.safeParse([...latest.values()].sort((first, second) => first.slot - second.slot)).data;
}

export function attemptSnapshot(job: GenerationRow, slot: VariationSlot, attempt: number, assetId: string | undefined): StudioVariation | undefined {
  const base = { slot, attemptId: job.id, attempt };
  if (job.status === "succeeded") return assetId ? { ...base, status: job.status, assetId } : undefined;
  if (job.status === "failed") return { ...base, status: job.status, error: job.error ?? "Couldn’t finish this image. Try again." };
  return { ...base, status: job.status };
}

export async function queueVariations(tx: Transaction, source: GenerationSource & { messageId: string }, now: Date, limit: number,
  slots: readonly VariationSlot[], attempt: number) {
  await queueGenerationAttempts(tx, { ...source, action: "generate" }, now, limit,
    slots.map(slot => attemptKey(source.messageId, slot, attempt)));
}

export function usageMonth(date: Date) {
  return `${date.toISOString().slice(0, 7)}-01`;
}

export async function queueGenerationAttempts(tx: Transaction, { payerId, ...source }: GenerationSource & Pick<GenerationRow, "action">,
  now: Date, limit: number, keys: readonly string[]) {
  const month = usageMonth(now);
  const cost = keys.length;
  const reservation = await tx.execute(db.raw.sql`
    INSERT INTO "MonthlyUsage" ("payerId", "month", "used")
    SELECT ${payerId}, ${month}::date, ${cost}::int WHERE ${cost}::int <= ${limit}::int
    ON CONFLICT ("payerId", "month") DO UPDATE SET "used" = "MonthlyUsage"."used" + EXCLUDED."used"
    WHERE "MonthlyUsage"."used" + EXCLUDED."used" <= ${limit}::int
  `.affectedCount().build());
  if (reservation.affectedRows !== 1) throw new GenerationLimitError();

  for (const idempotencyKey of keys) {
    const id = randomUUID();
    await tx.orm.public.Generation.create({ ...source, id, status: "queued", error: null,
      idempotencyKey, providerTaskId: null,
      createdAt: now, startedAt: null, finishedAt: null });
    await tx.execute(db.raw.sql`
      INSERT INTO "CreditEntry" ("id", "userId", "payerId", "month", "generationId", "kind", "amount", "createdAt")
      VALUES (${randomUUID()}::uuid, ${source.userId}, ${payerId}, ${month}::date, ${id}::uuid, 'charge', 1, ${now.toISOString()}::timestamptz)
    `.affectedCount().build());
  }
}

export async function retryVariation(scope: StudioScope, job: GenerationRow, limit: number) {
  const { userId } = scope;
  const identity = readAttempt(job);
  if (!identity) return { status: "missing" } as const;
  if (job.status !== "failed") return { status: "conflict" } as const;

  const { messageId, slot, attempt } = identity;
  const idempotencyKey = attemptKey(messageId, slot, attempt + 1);
  return db.transaction(async tx => {
    if (!await lockStudioChat(tx, scope, job.chatId)) return { status: "missing" } as const;
    const { Generation, User } = tx.orm.public;
    const existing = await Generation.where({ chatId: job.chatId, idempotencyKey }).first();
    if (existing) return { status: "saved", messageId } as const;
    await User.upsert({ create: { id: userId }, update: { id: userId } });
    await queueVariations(tx, { userId, payerId: studioPayerId(scope), messageId, chatId: job.chatId, sourceAssetId: job.sourceAssetId,
      providerInput: job.providerInput }, new Date(), limit, [slot], attempt + 1);
    return { status: "saved", messageId } as const;
  });
}

export async function readOwnedVariations(scope: StudioScope, messageId: string) {
  const { Generation, Asset } = db.orm.public;
  const chat = await readMessageChat(scope, messageId);
  if (!chat) return null;
  const jobs = (await Generation.where({ chatId: chat.id, messageId }).all()).filter(readAttempt);
  if (!jobs.length) return null;
  const ids = jobs.filter(job => job.status === "succeeded").map(job => job.id);
  const assets = ids.length ? await Asset.where({ chatId: chat.id, kind: "result" })
    .where(asset => asset.generationId.in(ids)).select("generationId", "id").all() : [];
  const variations = variationSnapshot(jobs, new Map(assets.map(asset => [asset.generationId, asset])));
  return variations ? { variations, jobs } : null;
}

export async function readOwnedGeneration(scope: StudioScope, id: string) {
  const { Generation } = db.orm.public;
  const reference = await Generation.where({ id }).select("chatId").first();
  if (!reference || !await readOwnedChat(scope, reference.chatId)) return null;
  return Generation.where({ id, chatId: reference.chatId }).first();
}

export function readGeneration(userId: string, id: string) {
  return db.orm.public.Generation.where({ userId, id }).first();
}

export async function claimGeneration(userId: string, id: string) {
  return db.orm.public.Generation.where({ userId, id, status: "queued" })
    .updateAndCount({ status: "running", startedAt: new Date() });
}

export function recordProviderTask(userId: string, id: string, providerTaskId: string) {
  return db.orm.public.Generation.where({ userId, id, status: "running", providerTaskId: null }).updateAndCount({ providerTaskId });
}

export async function reserveProviderWrite(job: GenerationRow, duration: number) {
  const now = new Date();
  const until = new Date(now.getTime() + duration);
  const changed = await db.execute(db.raw.sql`
    UPDATE "Generation" SET "providerWriteUntil" = ${until.toISOString()}::timestamptz
    WHERE "id" = ${job.id}::uuid AND "userId" = ${job.userId} AND "status" = 'running'
      AND ("providerWriteUntil" IS NULL OR "providerWriteUntil" <= ${now.toISOString()}::timestamptz)
  `.affectedCount().build());
  return changed.affectedRows ? until : null;
}

export function releaseProviderWrite(job: GenerationRow, until: Date) {
  return db.orm.public.Generation.where({ id: job.id, userId: job.userId, providerWriteUntil: until })
    .updateAndCount({ providerWriteUntil: null });
}

export function completeGeneration(job: GenerationRow, image: Pick<AssetRow, "cloudinaryAssetId" | "publicId" | "width" | "height" | "format" | "bytes">) {
  return db.transaction(async tx => {
    const { Asset, Chat, Generation } = tx.orm.public;
    const now = new Date();
    const changed = await Generation.where({ userId: job.userId, id: job.id, status: "running" })
      .updateAndCount({ status: "succeeded", finishedAt: now });
    if (!changed) return;
    const assetId = randomUUID();
    await Asset.create({ ...image, id: assetId, userId: job.userId, chatId: job.chatId, generationId: job.id,
      kind: "result", parentId: job.sourceAssetId, headline: null, createdAt: now });
    if (isEditAction(job.action)) {
      await Chat.where({ id: job.chatId, selectedAssetId: job.sourceAssetId })
        .updateAndCount({ selectedAssetId: assetId });
    }
  });
}

export function failGeneration(userId: string, id: string, error: string) {
  return db.transaction(async tx => {
    const now = new Date();
    const changed = await tx.orm.public.Generation.where({ userId, id, status: "running" })
      .updateAndCount({ status: "failed", finishedAt: now, error });
    if (!changed) return;
    const refunded = await tx.execute(db.raw.sql`
      WITH refund AS (
        INSERT INTO "CreditEntry" ("id", "userId", "payerId", "month", "generationId", "kind", "amount", "createdAt")
        SELECT ${randomUUID()}::uuid, "userId", "payerId", "month", "generationId", 'refund', "amount", ${now.toISOString()}::timestamptz
        FROM "CreditEntry" WHERE "userId" = ${userId} AND "generationId" = ${id}::uuid AND "kind" = 'charge'
        RETURNING "payerId", "month", "amount"
      )
      UPDATE "MonthlyUsage" AS usage SET "used" = usage."used" - refund."amount"
      FROM refund WHERE usage."payerId" = refund."payerId" AND usage."month" = refund."month"
    `.affectedCount().build());
    if (refunded.affectedRows !== 1) throw new Error("Generation charge was not available to refund.");
  });
}
