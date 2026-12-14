import "dotenv/config";

import type { Scalars } from "@prisma/orm-postgres/family-contract/types";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { z } from "zod";
import { uploadAuthenticatedImage } from "../lib/cloudinary/assets";
import type { Models } from "./contract.d";
import { db } from "./db";
import { studioSamples } from "./studio-samples";

const clerkUserId = z.string().regex(/^user_[A-Za-z0-9]+$/);
const artworkDirectory = new URL("../lib/data/studio/artwork/", import.meta.url);

function seedId(userId: string, key: string) {
  const bytes = createHash("sha256").update(`adpulse/studio-seed/${userId}/${key}`).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x80;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function confirmDevelopmentUser(userId: string) {
  const key = process.env.CLERK_SECRET_KEY;
  if (!key?.startsWith("sk_test_")) throw new Error("The Studio seed requires a Clerk development key.");

  const response = await fetch(`https://api.clerk.com/v1/users/${userId}`, {
    headers: { Authorization: `Bearer ${key}`, "Clerk-API-Version": "2026-05-12" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Clerk could not verify the development account (${response.status}).`);

  const user = z.object({ id: clerkUserId }).safeParse(await response.json());
  if (!user.success || user.data.id !== userId) throw new Error("Clerk returned an unexpected development account.");
}

async function uploadArtwork(filename: string, publicId: string) {
  const bytes = await readFile(new URL(filename, artworkDirectory));
  return uploadAuthenticatedImage(new File([new Uint8Array(bytes)], filename, { type: "image/webp" }), publicId);
}

async function prepareChat(userId: string, sample: (typeof studioSamples)[number]) {
  const chatId = seedId(userId, sample.photo);
  const photoId = seedId(userId, `${sample.photo}/upload`);
  const createdAt = new Date(sample.createdAt);
  const photoName = sample.photo.replace(/\.webp$/, "");
  const photo = await uploadArtwork(sample.photo, `development/studio/${chatId}/${photoName}`);
  const assets: Scalars<Models.public_Asset>[] = [
    { ...photo, id: photoId, chatId, userId, kind: "upload", parentId: null, generationId: null, headline: null, createdAt },
  ];
  const messages: Scalars<Models.public_Message>[] = [];
  const jobs: Scalars<Models.public_Generation>[] = [];
  let lastActivityAt = createdAt;

  for (const [messageIndex, entry] of sample.messages.entries()) {
    const messageId = seedId(userId, `${sample.photo}/message/${messageIndex}`);
    const messageTime = new Date(createdAt.getTime() + messageIndex * 30_000);
    const base = { id: messageId, chatId, userId, sourceAssetId: null, createdAt: messageTime };
    if ("reply" in entry) {
      messages.push({ ...base, role: "assistant", text: entry.reply, action: null, photoAssetId: null, idempotencyKey: null });
      continue;
    }

    const idempotencyKey = `studio-seed:${messageId}`;
    messages.push({ ...base, role: "user", text: entry.prompt, action: "generate", photoAssetId: photoId, idempotencyKey });
    lastActivityAt = messageTime;

    for (const [jobIndex, job] of (entry.jobs ?? []).entries()) {
      const id = seedId(userId, `${messageId}/generation/${jobIndex}`);
      const jobTime = new Date(messageTime.getTime() + (jobIndex + 1) * 1000);
      const finishedAt = job.status === "succeeded" || job.status === "failed" ? jobTime : null;
      jobs.push({
        id, chatId, userId, messageId, action: "generate", sourceAssetId: photoId,
        providerInput: entry.prompt, status: job.status, idempotencyKey: `${idempotencyKey}:${jobIndex + 1}`,
        providerTaskId: null, error: job.status === "failed" ? "Couldn’t generate your ad" : null,
        createdAt: jobTime, startedAt: job.status === "queued" ? null : jobTime, finishedAt, providerWriteUntil: null,
      });
      if (job.status === "succeeded") {
        const result = await uploadArtwork(job.artwork, `generations/${id}`);
        assets.push({ ...result, id: seedId(userId, `${id}/asset`), chatId, userId, kind: "result",
          parentId: photoId, generationId: id, headline: null, createdAt: jobTime });
      }
    }
  }

  const chat = { id: chatId, userId, organizationId: null, title: sample.title, createdAt, lastActivityAt, selectedAssetId: null };
  return { chat, messages, assets, jobs };
}

async function seed() {
  if (process.env.NODE_ENV === "production") throw new Error("The Studio seed runs only in development.");
  const id = clerkUserId.safeParse(process.argv[2]);
  if (!id.success) throw new Error("Pass the Clerk development user ID as the first argument.");

  const userId = id.data;
  await confirmDevelopmentUser(userId);
  const pending: Awaited<ReturnType<typeof prepareChat>>[] = [];
  for (const sample of studioSamples) {
    const existing = await db.orm.public.Chat.where({ id: seedId(userId, sample.photo), userId, organizationId: null }).first();
    if (!existing) pending.push(await prepareChat(userId, sample));
  }
  if (!pending.length) {
    console.log("All four Studio sample chats are already present for this account.");
    return;
  }

  const created = await db.transaction(async tx => {
    const { User, Chat, Asset, Message, Generation } = tx.orm.public;
    await User.upsert({ create: { id: userId }, update: { id: userId } });
    let count = 0;
    for (const { chat, messages, assets, jobs } of pending) {
      if (await Chat.where({ id: chat.id, userId, organizationId: null }).first()) continue;
      await Chat.create(chat);
      for (const asset of assets) if (asset.kind === "upload") await Asset.create(asset);
      for (const message of messages) await Message.create(message);
      for (const job of jobs) await Generation.create(job);
      const results = assets.filter(asset => asset.kind === "result");
      for (const asset of results) await Asset.create(asset);
      if (results[0] && jobs.at(-1)?.status === "succeeded") {
        await Chat.where({ id: chat.id, userId, organizationId: null }).update({ selectedAssetId: results[0].id });
      }
      count++;
    }
    return count;
  });
  console.log(`Created ${created} Studio sample chat(s) for the development account.`);
}

void seed().catch((error: unknown) => {
  console.error("Studio seed failed", { reason: error instanceof Error ? error.message : String(error) });
  process.exitCode = 1;
}).finally(() => db.close());
