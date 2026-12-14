import { setTimeout as delay } from "node:timers/promises";
import { CloudinaryError } from "@/lib/cloudinary/assets";
import { findFilledImage, readFillSize, startFill } from "@/lib/cloudinary/fill";
import { checkGeneration, findGeneratedImage, GenerationRejected, startGeneration, storeGeneratedImage } from "@/lib/cloudinary/generation";
import { claimGeneration, completeGeneration, failGeneration, studioAttempt, readGeneration,
  recordProviderTask, releaseProviderWrite, reserveProviderWrite, type GenerationRow } from "@/lib/data/studio/generations";
import { db } from "@/prisma/db";

const pollInterval = 2_000;
const generationDeadline = 4 * 60_000;
const fillDeadline = 90_000;
const recoveryDelay = 60_000;
const fillWriteWindow = 5 * 60_000;
const uploadWriteWindow = 60_000;
const active = new Set<string>();

function deadlineFor(job: GenerationRow) {
  if (job.action === "fill" && job.startedAt) return job.startedAt.getTime() + fillDeadline;
  return job.createdAt.getTime() + generationDeadline;
}

function logFailure(operation: string, id: string, error: unknown) {
  console.error(operation, { generationId: id, errorType: error instanceof Error ? error.name : "unknown",
    status: error instanceof GenerationRejected ? error.status : undefined,
    detail: error instanceof CloudinaryError ? error.message : undefined });
}

async function startOwnedGeneration(job: GenerationRow) {
  const { userId, id, sourceAssetId, chatId, providerInput, action } = job;
  const photo = await db.orm.public.Asset.where({ chatId, id: sourceAssetId, kind: action === "generate" ? "upload" : "result" }).first();
  if (!photo) {
    await failGeneration(userId, id, "The source image is unavailable. Choose another image.");
    return;
  }
  let writeUntil: Date | null = null;
  try {
    if (action === "fill") {
      writeUntil = await reserveProviderWrite(job, fillWriteWindow);
      if (!writeUntil) return;
      const image = await startFill(id, photo, readFillSize(providerInput));
      if (image) {
        await completeGeneration(job, image);
        await releaseProviderWrite(job, writeUntil);
      }
      return;
    }
    const task = await startGeneration(providerInput, photo.cloudinaryAssetId);
    await recordProviderTask(userId, id, task);
  } catch (error) {
    logFailure("Could not start Cloudinary generation", id, error);
    if (error instanceof GenerationRejected) {
      await failGeneration(userId, id, "Cloudinary couldn’t start this request. Try again.");
      if (writeUntil) await releaseProviderWrite(job, writeUntil);
    }
  }
}

async function settleGeneration(job: GenerationRow) {
  const { userId, id, providerTaskId, action, providerInput } = job;
  if (action === "fill") {
    if (Date.now() >= deadlineFor(job)) {
      await expireGeneration(job);
      return true;
    }
    const image = await findFilledImage(id, readFillSize(providerInput));
    if (!image) return false;
    await completeGeneration(job, image);
    if (job.providerWriteUntil) await releaseProviderWrite(job, job.providerWriteUntil);
    return true;
  }
  if (providerTaskId) {
    const task = await checkGeneration(providerTaskId);
    if (task.status === "failed" || task.status === "invalid") {
      await failGeneration(userId, id, "Cloudinary couldn’t finish this image. Try again.");
      return true;
    }
    if (task.status === "completed") {
      const stored = await findGeneratedImage(id);
      if (stored) await completeGeneration(job, stored);
      else {
        const writeUntil = await reserveProviderWrite(job, uploadWriteWindow);
        if (!writeUntil) return false;
        const image = await storeGeneratedImage(id, task.url);
        await completeGeneration(job, image);
        await releaseProviderWrite(job, writeUntil);
      }
      return true;
    }
  }
  if (Date.now() < deadlineFor(job)) return false;
  await expireGeneration(job);
  return true;
}

async function expireGeneration(job: GenerationRow) {
  const lookup = job.action === "fill" ? findFilledImage(job.id, readFillSize(job.providerInput)) : findGeneratedImage(job.id);
  const stored = await lookup.catch(error => {
    logFailure("Could not reconcile the Cloudinary result", job.id, error);
    return null;
  });
  if (stored) {
    await completeGeneration(job, stored);
    if (job.action === "fill" && job.providerWriteUntil) await releaseProviderWrite(job, job.providerWriteUntil);
  }
  else await failGeneration(job.userId, job.id, "This request took too long. Try again.");
}

async function runGeneration(userId: string, id: string) {
  const initialJob = await readGeneration(userId, id);
  if (!initialJob || !studioAttempt(initialJob)) return;
  if (initialJob.status === "queued") {
    const claim = await claimGeneration(userId, id);
    if (!claim) return;
    if (Date.now() >= deadlineFor(initialJob)) {
      await expireGeneration(initialJob);
      return;
    }
    await startOwnedGeneration(initialJob);
  }

  for (;;) {
    const job = await readGeneration(userId, id);
    if (job?.status !== "running") return;
    try {
      if (await settleGeneration(job)) return;
    } catch (error) {
      if (Date.now() >= deadlineFor(job)) {
        logFailure("Cloudinary generation did not finish", id, error);
        await expireGeneration(job);
        return;
      }
    }
    await delay(pollInterval);
  }
}

export function needsGenerationRecovery(job: GenerationRow) {
  return (job.status === "queued" || job.status === "running") && Date.now() - job.createdAt.getTime() >= recoveryDelay;
}

export async function recoverGeneration(job: GenerationRow) {
  const { userId, id } = job;
  if (job.status === "queued") {
    await runGenerationJobs(userId, [id]);
    return;
  }
  if (job.status !== "running") return;
  const key = `${userId}:${id}`;
  if (active.has(key)) return;
  active.add(key);
  try {
    await settleGeneration(job);
  } catch (error) {
    if (Date.now() >= deadlineFor(job)) {
      logFailure("Could not recover the Cloudinary generation", id, error);
      await expireGeneration(job);
    }
  } finally {
    active.delete(key);
  }
}

export function runGenerationJobs(userId: string, ids: readonly string[]) {
  return Promise.all(ids.map(id => {
    const key = `${userId}:${id}`;
    if (active.has(key)) return;
    active.add(key);
    return runGeneration(userId, id).finally(() => active.delete(key));
  }));
}
