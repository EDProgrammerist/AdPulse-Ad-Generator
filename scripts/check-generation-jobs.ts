import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { claimGeneration, completeGeneration, failGeneration, GenerationLimitError, queueVariations,
  readOwnedVariations, retryVariation } from "@/lib/data/studio/generations";
import { runGenerationJobs } from "@/lib/jobs/generate";
import { variationSlots } from "@/lib/studio/variations";
import { db } from "@/prisma/db";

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
}

void checkJobs().finally(() => db.close()).catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
