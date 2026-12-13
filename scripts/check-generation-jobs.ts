import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { EditSubmission } from "@/lib/actions/ad-edits";
import { readOwnedEdit, retryEdit, saveEdit, selectStudioAsset } from "@/lib/data/studio/edits";
import { claimGeneration, completeGeneration, failGeneration, GenerationLimitError, queueVariations,
  readGeneration, readOwnedVariations, retryVariation } from "@/lib/data/studio/generations";
import { runGenerationJobs } from "@/lib/jobs/generate";
import { variationSlots } from "@/lib/studio/variations";
import { db } from "@/prisma/db";

async function checkEdits(userId: string, chatId: string, sourceAssetId: string, uploadId: string) {
  const foreignUser = `other-${userId}`;
  const request: EditSubmission = { chatId, sourceAssetId, action: "edit", prompt: "Use warmer lighting", requestId: randomUUID() };
  assert.equal((await saveEdit(foreignUser, request, 1)).status, "missing");
  assert.equal((await saveEdit(userId, { ...request, sourceAssetId: uploadId }, 1)).status, "missing");
  const contender = { ...request, requestId: randomUUID() };
  const [initial, duplicate, concurrent] = await Promise.all([saveEdit(userId, request, 1),
    saveEdit(userId, request, 1), saveEdit(userId, contender, 1)]);
  // Either request key can win the race. First verify the mutual exclusion, then replay the winning key.
  const winningRequest = initial.status === "saved" ? request : contender;
  const accepted = initial.status === "saved" ? initial : concurrent;
  assert.equal(accepted.status, "saved");
  assert.equal([initial, duplicate, concurrent].filter(result => result.status === "active").length, initial.status === "saved" ? 1 : 2);
  if (initial.status === "saved") assert.deepEqual(duplicate, initial);
  assert.deepEqual(await saveEdit(userId, winningRequest, 1), accepted);
  assert.equal((await saveEdit(userId, { ...winningRequest, prompt: "Different prompt" }, 1)).status, "conflict");
  const first = await readOwnedEdit(userId, accepted.messageId);
  assert(first);
  assert.equal(first.jobs.length, 1);
  assert.equal(await readOwnedEdit(foreignUser, accepted.messageId), null);
  assert.equal(await selectStudioAsset(foreignUser, chatId, sourceAssetId), false);
  assert.equal(await selectStudioAsset(userId, chatId, uploadId), false);
  await assert.rejects(saveEdit(userId, { ...winningRequest, requestId: randomUUID(), action: "remove" }, 1), GenerationLimitError);

  const firstAttempt = first.jobs[0];
  assert.equal(await claimGeneration(userId, firstAttempt.id), 1);
  await Promise.all([failGeneration(userId, firstAttempt.id, "Fixture failure"), failGeneration(userId, firstAttempt.id, "Fixture failure")]);
  const failed = await readGeneration(userId, firstAttempt.id);
  assert(failed);
  const retries = await Promise.all([retryEdit(userId, failed, 1), retryEdit(userId, failed, 1)]);
  assert.deepEqual(retries, [{ status: "saved", messageId: accepted.messageId }, { status: "saved", messageId: accepted.messageId }]);
  const retried = await readOwnedEdit(userId, accepted.messageId);
  assert(retried);
  assert.equal(retried.jobs.length, 2);
  const child = await saveFixtureResult(userId, retried.edit.attempt.attemptId);
  assert.equal(child.parentId, sourceAssetId);
  assert.equal((await readOwnedEdit(userId, accepted.messageId))?.edit.selectedAssetId, child.id);

  const branch = await saveEdit(userId, { ...request, action: "background", requestId: randomUUID() }, 2);
  assert.equal(branch.status, "saved");
  const pending = await readOwnedEdit(userId, branch.messageId);
  assert(pending);
  assert(await selectStudioAsset(userId, chatId, sourceAssetId));
  assert(await selectStudioAsset(userId, chatId, child.id));
  const sibling = await saveFixtureResult(userId, pending.edit.attempt.attemptId);
  assert.equal(sibling.parentId, sourceAssetId);
  assert.notEqual(sibling.id, child.id);
  assert.equal((await readOwnedEdit(userId, branch.messageId))?.edit.selectedAssetId, child.id);

  const { CreditEntry } = db.orm.public;
  const entries = await CreditEntry.where({ userId, generationId: firstAttempt.id }).all();
  assert.deepEqual(entries.map(entry => entry.kind).sort(), ["charge", "refund"]);
  assert.deepEqual(entries[0].month, entries[1].month);
  console.log("Verified edit ownership, idempotency, active-job exclusion, allowance, concurrent retry, refunds, lineage and selection.");
}

async function saveFixtureResult(userId: string, id: string) {
  assert.equal(await claimGeneration(userId, id), 1);
  const job = await readGeneration(userId, id);
  assert(job);
  await completeGeneration(job, { cloudinaryAssetId: randomUUID(), publicId: `generations/${id}`,
    width: 1, height: 1, bytes: 100, format: "png" });
  const result = await db.orm.public.Asset.where({ userId, generationId: id }).first();
  assert(result);
  return result;
}

async function checkJobs() {
  const userId = `generation-check-${randomUUID()}`;
  const chatId = randomUUID();
  const messageId = randomUUID();
  const sourceAssetId = randomUUID();
  const providerInput = "Generation job smoke fixture";
  const now = new Date();
  const previousMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0));
  const source = { userId, chatId, messageId, sourceAssetId, providerInput };

  await db.transaction(async tx => {
    const { User, Chat, Message, Asset } = tx.orm.public;
    await User.create({ id: userId });
    await Chat.create({ id: chatId, userId, title: providerInput,
      selectedAssetId: null, createdAt: previousMonth, lastActivityAt: previousMonth });
    await Asset.create({ id: sourceAssetId, userId, chatId, kind: "upload", parentId: null, generationId: null,
      cloudinaryAssetId: randomUUID(), publicId: `fixtures/${sourceAssetId}`, width: 1, height: 1,
      bytes: 100, format: "png", headline: null, createdAt: previousMonth });
    await Message.create({ id: messageId, userId, chatId, role: "user", action: "generate", text: providerInput,
      photoAssetId: sourceAssetId, sourceAssetId: null, idempotencyKey: randomUUID(), createdAt: previousMonth });
    await queueVariations(tx, source, previousMonth, 2, variationSlots, 1);
  });

  const initial = await readOwnedVariations(userId, messageId);
  assert(initial);
  assert.equal(await readOwnedVariations(`other-${userId}`, messageId), null);
  assert.deepEqual(initial.variations.map(variation => variation.status), ["queued", "queued"]);
  await assert.rejects(db.transaction(tx => queueVariations(tx, source, previousMonth, 2, variationSlots, 2)), GenerationLimitError);
  const [first, second] = initial.variations;
  const contenders = await Promise.all([claimGeneration(userId, first.attemptId), claimGeneration(userId, first.attemptId)]);
  assert.deepEqual(contenders.sort(), [0, 1]);
  assert.equal(await claimGeneration(userId, second.attemptId), 1);
  const job = initial.jobs.find(job => job.id === second.attemptId);
  assert(job);
  await completeGeneration(job, { cloudinaryAssetId: randomUUID(), publicId: `generations/${job.id}`,
    width: 1, height: 1, bytes: 100, format: "png" });

  await Promise.all([failGeneration(userId, first.attemptId, "Fixture failure"), failGeneration(userId, first.attemptId, "Fixture failure")]);
  const mixed = await readOwnedVariations(userId, messageId);
  assert.deepEqual(mixed?.variations.map(variation => variation.status), ["failed", "succeeded"]);
  const retries = await Promise.all([retryVariation(userId, first.attemptId, 1), retryVariation(userId, first.attemptId, 1)]);
  assert.deepEqual(retries, [{ status: "saved", messageId }, { status: "saved", messageId }]);
  const retried = await readOwnedVariations(userId, messageId);
  assert(retried);
  assert.equal(retried.jobs.length, 3);
  assert.deepEqual(retried.variations.map(variation => variation.status), ["queued", "succeeded"]);
  assert.equal(retried.variations[1].attemptId, second.attemptId);
  assert.equal(retried.variations[0].attempt, 2);

  const { CreditEntry, Generation, MonthlyUsage } = db.orm.public;
  const charges = await CreditEntry.where({ userId, kind: "charge" }).all();
  const refunds = await CreditEntry.where({ userId, kind: "refund" }).all();
  assert.equal(charges.length, 3);
  assert.equal(refunds.length, 1);
  assert.deepEqual(refunds[0].month, charges.find(charge => charge.generationId === first.attemptId)?.month);
  const successor = retried.variations[0].attemptId;
  await Generation.where({ userId, id: successor }).update({ createdAt: previousMonth });
  await runGenerationJobs(userId, [successor]);
  const recovered = await readOwnedVariations(userId, messageId);
  assert.deepEqual(recovered?.variations.map(variation => variation.status), ["failed", "succeeded"]);
  assert.deepEqual((await MonthlyUsage.where({ userId }).orderBy(usage => usage.month.asc()).all()).map(usage => usage.used), [1, 0]);
  console.log("Verified guarded credit limits, exclusive claims, partial success, concurrent retries, and refunds to the original UTC month. No provider generation starts.");
  const result = mixed?.variations[1];
  assert(result?.status === "succeeded");
  await checkEdits(userId, chatId, result.assetId, sourceAssetId);
}

void checkJobs().finally(() => db.close()).catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
