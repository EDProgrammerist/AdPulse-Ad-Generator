import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { EditSubmission } from "@/lib/actions/ad-edits";
import { readOwnedEdit, retryEdit, saveEdit, selectStudioAsset } from "@/lib/data/studio/edits";
import { claimGeneration, completeGeneration, failGeneration, GenerationLimitError, queueVariations,
  readGeneration, readOwnedGeneration, readOwnedVariations, retryVariation, usageMonth } from "@/lib/data/studio/generations";
import { readFilledImage, readFillJob, readPreviewSource, reserveFill, saveHeadline } from "@/lib/data/studio/preview";
import { readOwnedChat } from "@/lib/data/studio/scope";
import { runGenerationJobs } from "@/lib/jobs/generate";
import { defaultVariationCount, variationSlots } from "@/lib/studio/variations";
import { db } from "@/prisma/db";

const standardSlots = variationSlots.slice(0, defaultVariationCount);

async function checkTeamJobs(personalChatId: string, personalOwnerId: string, personalAssetId: string) {
  const teamId = `org_${randomUUID()}`;
  const owner = { userId: personalOwnerId, organizationId: teamId };
  const teammate = { userId: `teammate-${randomUUID()}`, organizationId: teamId };
  const personal = { userId: owner.userId, organizationId: null };
  const otherTeam = { userId: owner.userId, organizationId: `org_${randomUUID()}` };
  const now = new Date();
  const chatId = randomUUID();
  const sourceAssetId = randomUUID();
  const messageId = randomUUID();
  const providerInput = "Team generation smoke fixture";
  await db.transaction(async tx => {
    const { Chat, Message, Asset } = tx.orm.public;
    await Chat.create({ id: chatId, userId: owner.userId, organizationId: teamId, title: providerInput,
      selectedAssetId: null, createdAt: now, lastActivityAt: now });
    await Asset.create({ id: sourceAssetId, userId: owner.userId, chatId, kind: "upload", parentId: null, generationId: null,
      cloudinaryAssetId: randomUUID(), publicId: `fixtures/${sourceAssetId}`, width: 1, height: 1,
      bytes: 100, format: "png", headline: null, createdAt: now });
    await Message.create({ id: messageId, userId: owner.userId, chatId, role: "user", action: "generate", text: providerInput,
      photoAssetId: sourceAssetId, sourceAssetId: null, idempotencyKey: randomUUID(), createdAt: now });
    await queueVariations(tx, { userId: owner.userId, payerId: owner.userId, chatId, messageId, sourceAssetId, providerInput },
      now, 10, standardSlots, 1);
  });
  assert(await readOwnedChat(personal, personalChatId));
  assert(await readOwnedChat(teammate, chatId));
  assert.equal(await readOwnedChat(owner, personalChatId), null);
  assert.equal(await readOwnedChat(personal, chatId), null);
  assert.equal(await readOwnedChat(otherTeam, chatId), null);
  const teamJobs = await readOwnedVariations(teammate, messageId);
  assert(teamJobs);
  assert.equal(await readOwnedVariations(personal, messageId), null);
  assert.equal(await readOwnedVariations(otherTeam, messageId), null);
  const attemptId = teamJobs.variations[0].attemptId;
  assert.equal(await readOwnedGeneration(otherTeam, attemptId), null);
  const result = await saveFixtureResult(owner.userId, attemptId);
  const legacyJob = teamJobs.variations[1].attemptId;
  assert.equal(await claimGeneration(owner.userId, legacyJob), 1);
  await failGeneration(owner.userId, legacyJob, "Legacy team charge fixture");
  const legacyLedger = await db.orm.public.CreditEntry.where({ generationId: legacyJob }).all();
  assert.deepEqual(legacyLedger.map(entry => entry.kind).sort(), ["charge", "refund"]);
  assert(legacyLedger.every(entry => entry.payerId === owner.userId));
  const teamRequest: EditSubmission = { chatId, sourceAssetId: result.id, action: "edit", prompt: "Team prompt", requestId: randomUUID() };
  assert.equal(await selectStudioAsset(owner, chatId, personalAssetId), false);
  assert.equal(await selectStudioAsset(otherTeam, chatId, result.id), false);
  assert.equal((await saveEdit(personal, teamRequest, 10)).status, "missing");
  assert.equal((await saveEdit(teammate, { ...teamRequest, sourceAssetId: personalAssetId }, 10)).status, "missing");
  const saved = await saveEdit(teammate, teamRequest, 10);
  assert.equal(saved.status, "saved");
  const message = await db.orm.public.Message.where({ id: saved.messageId }).first();
  assert.equal(message?.userId, teammate.userId);
  const edit = await readOwnedEdit(owner, saved.messageId);
  assert(edit);
  assert.equal(await readOwnedEdit(otherTeam, saved.messageId), null);
  const first = edit.jobs[0];
  assert.equal(first.userId, teammate.userId);
  assert.equal(await claimGeneration(teammate.userId, first.id), 1);
  await failGeneration(teammate.userId, first.id, "Team edit fixture failure");
  const failed = await readOwnedGeneration(owner, first.id);
  assert(failed);
  const retries = await Promise.all([retryEdit(owner, failed, 10), retryEdit(teammate, failed, 10)]);
  assert(retries.every(retry => retry.status === "saved"));
  const retried = await readOwnedEdit(teammate, saved.messageId);
  assert(retried);
  assert.equal(retried.jobs.length, 2);
  const retryId = retried.edit.attempt.attemptId;
  const retry = retried.jobs.find(job => job.id === retryId);
  assert(retry);
  const charges = await db.orm.public.CreditEntry.where({ generationId: retryId }).all();
  assert.deepEqual(charges.map(entry => [entry.kind, entry.userId, entry.payerId]), [["charge", retry.userId, teamId]]);
  const child = await saveFixtureResult(retry.userId, retryId);
  assert.equal((await readOwnedEdit(owner, saved.messageId))?.edit.selectedAssetId, child.id);
  await selectStudioAsset(owner, chatId, child.id);
  await checkTeamFill(owner, teammate, otherTeam, chatId, result.id, child.id);
  console.log("Verified Personal and team isolation, teammate authorship, shared selection and one payer for a concurrent team retry.");
}

async function checkTeamFill(owner: Parameters<typeof reserveFill>[0], teammate: typeof owner, otherTeam: typeof owner,
  chatId: string, sourceId: string, selectedId: string) {
  const request = { requestId: randomUUID() };
  assert.equal(await readPreviewSource(otherTeam, sourceId), null);
  assert.equal(await saveHeadline(otherTeam, sourceId, "Out of scope"), false);
  assert.equal((await reserveFill(otherTeam, sourceId, request, 10)).status, "missing");
  assert.equal(await saveHeadline(owner, sourceId, "Shared headline"), true);
  assert.equal((await readPreviewSource(teammate, sourceId))?.asset.headline, "Shared headline");
  assert.equal(await saveHeadline(teammate, sourceId, null), true);
  assert.equal((await readPreviewSource(owner, sourceId))?.asset.headline, null);

  const [first, racing] = await Promise.all([reserveFill(owner, sourceId, request, 10),
    reserveFill(teammate, sourceId, { requestId: randomUUID() }, 10)]);
  assert(first.status === "ready" && first.job && racing.status === "ready" && racing.job);
  assert.equal(first.job.id, racing.job.id);
  const winningJob = first.job;
  const replay = await reserveFill(owner, sourceId, request, 0);
  assert(replay.status === "ready" && replay.job?.id === winningJob.id);
  assert.equal(await claimGeneration(winningJob.userId, winningJob.id), 1);
  await failGeneration(winningJob.userId, winningJob.id, "Fill fixture failure");
  const failed = await readFillJob(chatId, sourceId);
  assert(failed?.status === "failed");
  const automatic = await reserveFill(teammate, sourceId, { requestId: randomUUID() }, 10);
  assert(automatic.status === "ready" && automatic.job?.id === failed.id);

  const [retry, otherRetry] = await Promise.all([
    reserveFill(teammate, sourceId, { requestId: randomUUID(), retryId: failed.id }, 10),
    reserveFill(owner, sourceId, { requestId: randomUUID(), retryId: failed.id }, 10),
  ]);
  assert(retry.status === "ready" && retry.job && otherRetry.status === "ready" && otherRetry.job?.id === retry.job.id);
  const job = retry.job;
  assert.notEqual(job.id, failed.id);
  assert.equal(job.messageId, null);
  assert.equal(await claimGeneration(job.userId, job.id), 1);
  await completeGeneration(job, { cloudinaryAssetId: randomUUID(), publicId: `generations/${job.id}`,
    width: 16, height: 9, bytes: 100, format: "png" });
  const child = await readFilledImage(job);
  assert(child && child.parentId === sourceId);
  assert.equal(await readPreviewSource(owner, child.id), null);
  assert.equal((await readOwnedChat(owner, chatId))?.selectedAssetId, selectedId);
  const reuse = await reserveFill(owner, sourceId, { requestId: randomUUID() }, 0);
  assert(reuse.status === "ready" && reuse.job?.id === job.id && reuse.job.status === "succeeded");
  const { CreditEntry } = db.orm.public;
  const charges = await CreditEntry.where({ generationId: job.id }).all();
  assert.deepEqual(charges.map(entry => [entry.kind, entry.userId, entry.payerId]), [["charge", job.userId, owner.organizationId]]);
  const refunds = await CreditEntry.where({ generationId: failed.id }).all();
  assert.deepEqual(refunds.map(entry => entry.kind).sort(), ["charge", "refund"]);
  assert.deepEqual(refunds[0].month, refunds[1].month);
  console.log("Verified shared headline, one landscape fill under concurrent requests, explicit retry, refund, private scope and free reuse.");
}

async function checkEdits(userId: string, chatId: string, sourceAssetId: string, uploadId: string) {
  const scope = { userId, organizationId: null };
  const foreignScope = { userId: `other-${userId}`, organizationId: null };
  const request: EditSubmission = { chatId, sourceAssetId, action: "edit", prompt: "Use warmer lighting", requestId: randomUUID() };
  assert.equal((await saveEdit(foreignScope, request, 1)).status, "missing");
  assert.equal((await saveEdit(scope, { ...request, sourceAssetId: uploadId }, 1)).status, "missing");
  const contender = { ...request, requestId: randomUUID() };
  const [initial, duplicate, concurrent] = await Promise.all([saveEdit(scope, request, 1),
    saveEdit(scope, request, 1), saveEdit(scope, contender, 1)]);
  // Either request key can win the race. First verify the mutual exclusion, then replay the winning key.
  const winningRequest = initial.status === "saved" ? request : contender;
  const accepted = initial.status === "saved" ? initial : concurrent;
  assert.equal(accepted.status, "saved");
  assert.equal([initial, duplicate, concurrent].filter(result => result.status === "active").length, initial.status === "saved" ? 1 : 2);
  if (initial.status === "saved") assert.deepEqual(duplicate, initial);
  assert.deepEqual(await saveEdit(scope, winningRequest, 1), accepted);
  assert.equal((await saveEdit(scope, { ...winningRequest, prompt: "Different prompt" }, 1)).status, "conflict");
  const first = await readOwnedEdit(scope, accepted.messageId);
  assert(first);
  assert.equal(first.jobs.length, 1);
  assert.equal(await readOwnedEdit(foreignScope, accepted.messageId), null);
  assert.equal(await selectStudioAsset(foreignScope, chatId, sourceAssetId), false);
  assert.equal(await selectStudioAsset(scope, chatId, uploadId), false);
  await assert.rejects(saveEdit(scope, { ...winningRequest, requestId: randomUUID(), action: "remove" }, 1), GenerationLimitError);

  const firstAttempt = first.jobs[0];
  assert.equal(await claimGeneration(userId, firstAttempt.id), 1);
  await Promise.all([failGeneration(userId, firstAttempt.id, "Fixture failure"), failGeneration(userId, firstAttempt.id, "Fixture failure")]);
  const failed = await readGeneration(userId, firstAttempt.id);
  assert(failed);
  const retries = await Promise.all([retryEdit(scope, failed, 1), retryEdit(scope, failed, 1)]);
  assert.deepEqual(retries, [{ status: "saved", messageId: accepted.messageId }, { status: "saved", messageId: accepted.messageId }]);
  const retried = await readOwnedEdit(scope, accepted.messageId);
  assert(retried);
  assert.equal(retried.jobs.length, 2);
  const child = await saveFixtureResult(userId, retried.edit.attempt.attemptId);
  assert.equal(child.parentId, sourceAssetId);
  assert.equal((await readOwnedEdit(scope, accepted.messageId))?.edit.selectedAssetId, child.id);

  const branch = await saveEdit(scope, { ...request, action: "background", requestId: randomUUID() }, 2);
  assert.equal(branch.status, "saved");
  const pending = await readOwnedEdit(scope, branch.messageId);
  assert(pending);
  assert(await selectStudioAsset(scope, chatId, sourceAssetId));
  assert(await selectStudioAsset(scope, chatId, child.id));
  const sibling = await saveFixtureResult(userId, pending.edit.attempt.attemptId);
  assert.equal(sibling.parentId, sourceAssetId);
  assert.notEqual(sibling.id, child.id);
  assert.equal((await readOwnedEdit(scope, branch.messageId))?.edit.selectedAssetId, child.id);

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
  const scope = { userId, organizationId: null };
  const chatId = randomUUID();
  const messageId = randomUUID();
  const sourceAssetId = randomUUID();
  const providerInput = "Generation job smoke fixture";
  const now = new Date();
  const previousMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0));
  const source = { userId, payerId: userId, chatId, messageId, sourceAssetId, providerInput };

  await db.transaction(async tx => {
    const { User, Chat, Message, Asset } = tx.orm.public;
    await User.create({ id: userId });
    await Chat.create({ id: chatId, userId, organizationId: null, title: providerInput,
      selectedAssetId: null, createdAt: previousMonth, lastActivityAt: previousMonth });
    await Asset.create({ id: sourceAssetId, userId, chatId, kind: "upload", parentId: null, generationId: null,
      cloudinaryAssetId: randomUUID(), publicId: `fixtures/${sourceAssetId}`, width: 1, height: 1,
      bytes: 100, format: "png", headline: null, createdAt: previousMonth });
    await Message.create({ id: messageId, userId, chatId, role: "user", action: "generate", text: providerInput,
      photoAssetId: sourceAssetId, sourceAssetId: null, idempotencyKey: randomUUID(), createdAt: previousMonth });
    await queueVariations(tx, source, previousMonth, 2, standardSlots, 1);
  });

  const initial = await readOwnedVariations(scope, messageId);
  assert(initial);
  assert.equal(await readOwnedVariations({ userId: `other-${userId}`, organizationId: null }, messageId), null);
  assert.deepEqual(initial.variations.map(variation => variation.status), ["queued", "queued"]);
  await assert.rejects(db.transaction(tx => queueVariations(tx, source, previousMonth, 2, standardSlots, 2)), GenerationLimitError);
  const [first, second] = initial.variations;
  const contenders = await Promise.all([claimGeneration(userId, first.attemptId), claimGeneration(userId, first.attemptId)]);
  assert.deepEqual(contenders.sort(), [0, 1]);
  assert.equal(await claimGeneration(userId, second.attemptId), 1);
  const job = initial.jobs.find(job => job.id === second.attemptId);
  assert(job);
  await completeGeneration(job, { cloudinaryAssetId: randomUUID(), publicId: `generations/${job.id}`,
    width: 1, height: 1, bytes: 100, format: "png" });

  await Promise.all([failGeneration(userId, first.attemptId, "Fixture failure"), failGeneration(userId, first.attemptId, "Fixture failure")]);
  const mixed = await readOwnedVariations(scope, messageId);
  assert.deepEqual(mixed?.variations.map(variation => variation.status), ["failed", "succeeded"]);
  const failed = await readGeneration(userId, first.attemptId);
  assert(failed);
  const retries = await Promise.all([retryVariation(scope, failed, 1), retryVariation(scope, failed, 1)]);
  assert.deepEqual(retries, [{ status: "saved", messageId }, { status: "saved", messageId }]);
  const retried = await readOwnedVariations(scope, messageId);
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
  const recovered = await readOwnedVariations(scope, messageId);
  assert.deepEqual(recovered?.variations.map(variation => variation.status), ["failed", "succeeded"]);
  assert.deepEqual((await MonthlyUsage.where({ payerId: userId }).orderBy(usage => usage.month.asc()).all()).map(usage => usage.used), [1, 0]);
  console.log("Verified guarded credit limits, exclusive claims, partial success, concurrent retries, and refunds to the original UTC month. No provider generation starts.");
  const result = mixed?.variations[1];
  assert(result?.status === "succeeded");
  await checkEdits(userId, chatId, result.assetId, sourceAssetId);
  await checkTeamJobs(chatId, userId, result.assetId);
  await checkSharedQuota();
}

async function checkSharedQuota() {
  const organizationId = `org_${randomUUID()}`;
  const actors = [`quota-check-${randomUUID()}`, `quota-check-${randomUUID()}`];
  const now = new Date();
  const providerInput = "Shared quota fixture";
  const sources = Array.from({ length: 5 }, (_, index) => ({
    payerId: organizationId, userId: actors[index % actors.length], chatId: randomUUID(),
    sourceAssetId: randomUUID(), messageId: randomUUID(), providerInput,
  }));
  await db.transaction(async tx => {
    const { User, Chat, Asset, Message } = tx.orm.public;
    for (const id of actors) await User.create({ id });
    for (const source of sources) {
      const { userId, chatId, sourceAssetId, messageId } = source;
      await Chat.create({ id: chatId, userId, organizationId, title: providerInput, selectedAssetId: null, createdAt: now, lastActivityAt: now });
      await Asset.create({ id: sourceAssetId, userId, chatId, kind: "upload", parentId: null, generationId: null,
        cloudinaryAssetId: randomUUID(), publicId: `fixtures/${sourceAssetId}`, width: 1, height: 1,
        bytes: 100, format: "png", headline: null, createdAt: now });
      await Message.create({ id: messageId, userId, chatId, role: "user", action: "generate", text: providerInput,
        photoAssetId: sourceAssetId, sourceAssetId: null, idempotencyKey: randomUUID(), createdAt: now });
    }
  });
  const reservations = await Promise.allSettled(sources.map(source => db.transaction(tx =>
    queueVariations(tx, source, now, 9, variationSlots, 1))));
  assert.equal(reservations.filter(result => result.status === "fulfilled").length, 2);
  assert.equal(reservations.filter(result => result.status === "rejected" && result.reason instanceof GenerationLimitError).length, 3);
  const { CreditEntry, Generation, MonthlyUsage } = db.orm.public;
  const month = usageMonth(now);
  assert.equal((await MonthlyUsage.where({ payerId: organizationId, month }).first())?.used, 8);
  for (const payerId of actors) assert.equal(await MonthlyUsage.where({ payerId, month }).first(), null);
  const charges = await CreditEntry.where({ payerId: organizationId, kind: "charge" }).all();
  assert.equal(charges.length, 8);
  const chargedJob = await Generation.where({ id: charges[0].generationId }).firstOrThrow();
  const charged = await readOwnedVariations({ userId: chargedJob.userId, organizationId }, chargedJob.messageId ?? "");
  assert.deepEqual(charged?.variations.map(variation => variation.slot), [1, 2, 3, 4]);

  for (const charge of charges) {
    assert.equal(await claimGeneration(charge.userId, charge.generationId), 1);
    if (charge.generationId === chargedJob.id) {
      await Promise.all([failGeneration(charge.userId, charge.generationId, "Quota fixture failure"),
        failGeneration(charge.userId, charge.generationId, "Duplicate failure")]);
    } else {
      const job = await Generation.where({ id: charge.generationId }).firstOrThrow();
      await completeGeneration(job, { cloudinaryAssetId: randomUUID(), publicId: `generations/${job.id}`,
        width: 1, height: 1, bytes: 100, format: "png" });
    }
  }
  const refund = await CreditEntry.where({ payerId: organizationId, kind: "refund" }).all();
  assert.equal(refund.length, 1);
  assert.equal(refund[0].generationId, chargedJob.id);
  assert.equal((await MonthlyUsage.where({ payerId: organizationId, month }).first())?.used, charges.length - refund.length);
  console.log("Verified five concurrent requests share a cap across team members and chats, whole four-slot batches, and one partial refund.");
}

void checkJobs().finally(() => db.close()).catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
