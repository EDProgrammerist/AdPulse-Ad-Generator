import { db } from "@/prisma/db";
import { fillSize, isLandscape, type FillRequest, type FillStatus } from "@/lib/studio/preview";
import { studioPayerId, type StudioScope } from "@/lib/studio/scope";
import { isUniqueViolation, queueGenerationAttempts, type GenerationRow } from "./generations";
import { lockStudioChat, readOwnedChat } from "./scope";

export async function readPreviewSource(scope: StudioScope, id: string) {
  const { Asset, Generation } = db.orm.public;
  const reference = await Asset.where({ id, kind: "result" }).select("chatId", "generationId").first();
  if (!reference?.generationId) return null;
  const chat = await readOwnedChat(scope, reference.chatId);
  if (!chat) return null;
  const job = await Generation.where({ id: reference.generationId, chatId: chat.id }).select("action").first();
  if (!job || job.action === "fill") return null;
  const asset = await Asset.where({ id, chatId: chat.id, kind: "result" }).first();
  return asset ? { asset, chat } : null;
}

export async function saveHeadline(scope: StudioScope, id: string, headline: string | null) {
  const source = await readPreviewSource(scope, id);
  if (!source) return false;
  return db.transaction(async tx => {
    if (!await lockStudioChat(tx, scope, source.chat.id)) return false;
    return Boolean(await tx.orm.public.Asset.where({ id, chatId: source.chat.id, kind: "result" }).updateAndCount({ headline }));
  });
}

async function latestFill(Generation: typeof db.orm.public.Generation, chatId: string, sourceAssetId: string) {
  const jobs = Generation.where({ chatId, sourceAssetId, action: "fill" });
  return await jobs.where(job => job.status.in(["queued", "running", "succeeded"])).first()
    ?? await jobs.where({ status: "failed" }).orderBy([job => job.createdAt.desc(), job => job.id.desc()]).first();
}

export function readFillJob(chatId: string, sourceAssetId: string) {
  return latestFill(db.orm.public.Generation, chatId, sourceAssetId);
}

export function fillSnapshot(job: GenerationRow | null, alreadyLandscape: boolean): FillStatus {
  if (alreadyLandscape || job?.status === "succeeded") return { status: "available" };
  if (!job) return { status: "unrequested" };
  if (job.status === "failed") return { status: "failed", attemptId: job.id, error: job.error ?? "Couldn’t extend this image. Try again." };
  return { status: job.status };
}

export function readFilledImage(job: GenerationRow) {
  return db.orm.public.Asset.where({ chatId: job.chatId, generationId: job.id, parentId: job.sourceAssetId, kind: "result" }).first();
}

export async function reserveFill(scope: StudioScope, id: string, { requestId, retryId }: FillRequest, limit: number) {
  const source = await readPreviewSource(scope, id);
  if (!source) return { status: "missing" } as const;
  const { asset, chat } = source;
  if (isLandscape(asset)) return { status: "ready", job: null } as const;
  const idempotencyKey = `fill:${requestId}`;

  try {
    return await db.transaction(async tx => {
      if (!await lockStudioChat(tx, scope, chat.id)) return { status: "missing" } as const;
      const { Generation, User } = tx.orm.public;
      const replay = await Generation.where({ chatId: chat.id, idempotencyKey }).first();
      if (replay) return replay.sourceAssetId === id ? { status: "ready", job: replay } as const : { status: "conflict" } as const;
      const existing = await latestFill(Generation, chat.id, id);
      if (existing && (existing.status !== "failed" || existing.id !== retryId)) return { status: "ready", job: existing } as const;
      if (!existing && retryId) return { status: "conflict" } as const;

      await User.upsert({ create: { id: scope.userId }, update: { id: scope.userId } });
      await queueGenerationAttempts(tx, { userId: scope.userId, payerId: studioPayerId(scope), chatId: chat.id, sourceAssetId: id, action: "fill",
        messageId: null, providerInput: JSON.stringify(fillSize(asset)) }, new Date(), limit, [idempotencyKey]);
      const job = await Generation.where({ chatId: chat.id, idempotencyKey }).firstOrThrow();
      return { status: "ready", job } as const;
    });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    if (!await readOwnedChat(scope, chat.id)) return { status: "missing" } as const;
    const job = await readFillJob(chat.id, id);
    if (job) return { status: "ready", job } as const;
    throw error;
  }
}
