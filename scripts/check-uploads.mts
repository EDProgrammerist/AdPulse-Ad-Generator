import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";

const origin = new URL(process.env.CHECK_UPLOADS_ORIGIN ?? "http://localhost:3000");
assert(origin.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname),
  "CHECK_UPLOADS_ORIGIN must point to a local development server.");

function readSession(name: string) {
  const token = process.env[name];
  assert(token, `Set ${name} to a Clerk development session token.`);
  const [, payload] = token.split(".");
  assert(payload, `${name} must contain a session JWT.`);
  const claims = z.object({ sub: z.string().min(1), exp: z.number() })
    .safeParse(JSON.parse(Buffer.from(payload, "base64url").toString("utf8")));
  assert(claims.success && claims.data.exp > Date.now() / 1000, `${name} must contain an active session JWT.`);
  return { token, userId: claims.data.sub };
}

const owner = readSession("CHECK_UPLOADS_OWNER_TOKEN");
const other = readSession("CHECK_UPLOADS_OTHER_TOKEN");
assert.notEqual(owner.userId, other.userId, "Use two distinct Clerk development users.");
const live = process.argv.includes("--live");

const ticketSchema = z.object({
  id: z.uuid(),
  endpoint: z.url({ protocol: /^https$/, hostname: /^api\.cloudinary\.com$/ }),
  fields: z.record(z.string(), z.string()),
});
const savedSchema = z.object({ chatId: z.uuid(), messageId: z.uuid(), photoId: z.uuid() });
const tinyPng = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aTfkAAAAASUVORK5CYII=", "base64",
);
const fixture = live
  ? new File([await readFile(new URL("../lib/data/studio/artwork/headphones.webp", import.meta.url))], "headphones.webp", { type: "image/webp" })
  : new File([tinyPng], "upload-check.png", { type: "image/png" });
const format = live ? "webp" : "png";
const variationSchema = z.object({ slot: z.literal([1, 2]), attemptId: z.uuid(),
  status: z.enum(["queued", "running", "succeeded", "failed"]), assetId: z.uuid().optional(), error: z.string().optional() });

function request(url: string | URL, init: RequestInit) {
  return fetch(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(55_000) });
}

function studio(path: string, token: string | null, payload?: unknown) {
  const headers = new Headers();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (payload === undefined) return request(new URL(path, origin), { headers });
  headers.set("Content-Type", "application/json");
  return request(new URL(path, origin), { method: "POST", headers, body: JSON.stringify(payload) });
}

function status(response: Response, expected: readonly number[], label: string) {
  assert(expected.includes(response.status), `${label}: expected ${expected.join(" or ")}, got ${response.status}.`);
  console.log(`${label} (${response.status})`);
}

async function image(response: Response, label: string, type: string) {
  status(response, [200], label);
  assert.equal(response.headers.get("Content-Type"), type);
  assert.match(response.headers.get("Cache-Control") ?? "", /no-store/);
  assert((await response.arrayBuffer()).byteLength > 0, `${label}: image body is empty.`);
}

async function checkResults(messageId: string, delivery: string) {
  const path = `/api/studio/briefs/${messageId}`;
  status(await studio(path, other.token), [404], "Second user cannot read generation status");
  const deadline = Date.now() + 250_000;
  let statuses = "";
  while (Date.now() < deadline) {
    const response = await studio(path, owner.token);
    assert.equal(response.status, 200, "The owner can read generation status.");
    const variations = z.tuple([variationSchema, variationSchema]).parse(await response.json());
    assert.deepEqual(variations.map(variation => variation.slot), [1, 2]);
    const current = variations.map(variation => variation.status).join(", ");
    if (current !== statuses) console.log(`Variation statuses: ${current}`);
    statuses = current;
    assert(!variations.some(variation => variation.status === "failed"), `Generation failed: ${variations.find(variation => variation.error)?.error}`);
    if (variations.every(variation => variation.status === "succeeded")) {
      assert.notEqual(variations[0].assetId, variations[1].assetId, "Variations must have distinct asset IDs.");
      for (const variation of variations) {
        assert(variation.assetId);
        const imagePath = `/studio/assets/${variation.assetId}`;
        await image(await studio(imagePath, owner.token), `Owner can read variation ${variation.slot}`, "image/png");
        status(await studio(imagePath, other.token), [404], "Second user cannot read the result image");
        const retryPath = `/api/studio/generations/${variation.attemptId}/retry`;
        status(await studio(retryPath, other.token, {}), [404], "Second user cannot retry a variation");
        status(await studio(retryPath, owner.token, {}), [409], "A completed variation cannot be retried");
        for (const type of ["authenticated", "upload"]) {
          const url = `${delivery}/${type}/v1/generations/${variation.attemptId}.png`;
          status(await request(url, {}), [401, 403, 404], "Cloudinary refuses unsigned result delivery");
        }
      }
      return;
    }
    await delay(2_000);
  }
  throw new Error("Generation smoke check timed out.");
}

async function checkUploads() {
  const uploadsPath = "/api/studio/uploads";
  const briefsPath = "/api/studio/briefs";
  const file = { type: fixture.type, size: fixture.size };
  const denied = await studio(uploadsPath, null, file);
  status(denied, [302, 303, 307, 308, 401, 403], "Signed-out user cannot request an upload signature");
  status(await studio(uploadsPath, owner.token, { ...file, size: 10 * 1024 * 1024 }), [200], "The 10 MiB boundary is accepted for signing");
  status(await studio(uploadsPath, owner.token, { ...file, size: 10 * 1024 * 1024 + 1 }), [400], "Oversized files are refused");
  status(await studio(uploadsPath, owner.token, { ...file, type: "image/gif" }), [400], "Unsupported image types are refused");

  const signing = await studio(uploadsPath, owner.token, { ...file, public_id: "ignored-client-value" });
  status(signing, [200], "Owner can request an upload signature");
  const ticket = ticketSchema.parse(await signing.json());
  const [, , cloudName] = new URL(ticket.endpoint).pathname.split("/");
  assert.match(new URL(ticket.endpoint).pathname, /^\/v1_1\/[a-z0-9_-]+\/image\/upload$/i);
  const { public_id: publicId, asset_folder: folder, type, overwrite, signature } = ticket.fields;
  assert.match(folder, /^uploads\/[a-f0-9]{64}$/);
  assert.equal(publicId, `${folder}/${ticket.id}`);
  assert.equal(type, "authenticated");
  assert.equal(overwrite, "false");
  assert.match(signature, /^[a-f0-9]{64}$/);

  const signedForm = new FormData();
  for (const [key, value] of Object.entries(ticket.fields)) signedForm.set(key, value);
  signedForm.set("file", fixture);
  const uploaded = await request(ticket.endpoint, { method: "POST", body: signedForm });
  status(uploaded, [200], "Cloudinary accepts the signed upload");
  const cloudPhoto = z.object({ public_id: z.literal(publicId), type: z.literal("authenticated"),
    format: z.literal(format), version: z.int().positive() }).parse(await uploaded.json());

  const unsignedForm = new FormData();
  unsignedForm.set("file", fixture);
  status(await request(ticket.endpoint, { method: "POST", body: unsignedForm }), [400, 401, 403], "Cloudinary refuses an unsigned upload");
  const delivery = `https://res.cloudinary.com/${cloudName}/image`;
  const resource = `v${cloudPhoto.version}/${publicId}.${format}`;
  for (const path of [`authenticated/${resource}`, `authenticated/w_100/${resource}`, `upload/${resource}`]) {
    status(await request(`${delivery}/${path}`, {}), [401, 403, 404], "Cloudinary refuses unsigned image delivery");
  }

  const preview = `${uploadsPath}/${ticket.id}`;
  await image(await studio(preview, owner.token), "Owner can preview the uploaded photo", fixture.type);
  status(await studio(preview, other.token), [404], "Second user cannot preview the owner’s upload");

  const brief = { requestId: randomUUID(), prompt: "A product ad for the headphones in [1], on a cream pedestal with a warm studio light.",
    photo: { kind: "upload", id: ticket.id } };
  status(await studio(briefsPath, other.token, brief), [404], "Second user cannot attach the owner’s upload");
  status(await studio(briefsPath, owner.token, { ...brief, photo: { kind: "upload", id: randomUUID() } }),
    [404], "A missing upload does not create a chat");
  if (!live) {
    console.log("Upload access checks passed. No generation requests were accepted.");
    return;
  }
  const [first, retry] = await Promise.all([studio(briefsPath, owner.token, brief), studio(briefsPath, owner.token, brief)]);
  status(first, [200], "Owner can save the verified photo and prompt");
  status(retry, [200], "Concurrent retry succeeds");
  const saved = savedSchema.parse(await first.json());
  assert.deepEqual(savedSchema.parse(await retry.json()), saved, "Concurrent retry must return the same chat, message, and photo.");

  const savedPath = `/studio/assets/${saved.photoId}`;
  await image(await studio(savedPath, owner.token), "Owner can read the saved photo", fixture.type);
  status(await studio(savedPath, other.token), [404], "Second user cannot read the saved photo");
  status(await studio(briefsPath, other.token, { ...brief, chatId: saved.chatId, photo: { kind: "saved", id: saved.photoId } }),
    [404], "Second user cannot attach the saved photo");
  await checkResults(saved.messageId, delivery);
  const followUp = await studio(briefsPath, owner.token, { requestId: randomUUID(), chatId: saved.chatId,
    prompt: "A product ad for the headphones in [1], in a charcoal studio with soft cool lighting.",
    photo: { kind: "saved", id: saved.photoId } });
  status(followUp, [200], "Owner can reuse the verified photo in the same chat");
  const reused = savedSchema.parse(await followUp.json());
  assert.equal(reused.chatId, saved.chatId);
  assert.equal(reused.photoId, saved.photoId);
  assert.notEqual(reused.messageId, saved.messageId);
  await checkResults(reused.messageId, delivery);
  console.log("Four private ads and one source photo were saved in the fixture chat.");
}

void checkUploads().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
