import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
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

const ticketSchema = z.object({
  id: z.uuid(),
  endpoint: z.url({ protocol: /^https$/, hostname: /^api\.cloudinary\.com$/ }),
  fields: z.record(z.string(), z.string()),
});
const savedSchema = z.object({ chatId: z.uuid(), messageId: z.uuid(), photoId: z.uuid() });
const fixture = new File([Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aTfkAAAAASUVORK5CYII=", "base64",
)], "upload-check.png", { type: "image/png" });

function request(url: string | URL, init: RequestInit) {
  return fetch(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(25_000) });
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

async function image(response: Response, label: string) {
  status(response, [200], label);
  assert.match(response.headers.get("Content-Type") ?? "", /^image\/png\b/);
  assert.match(response.headers.get("Cache-Control") ?? "", /no-store/);
  assert((await response.arrayBuffer()).byteLength > 0, `${label}: image body is empty.`);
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
    format: z.literal("png"), version: z.int().positive() }).parse(await uploaded.json());

  const unsignedForm = new FormData();
  unsignedForm.set("file", fixture);
  status(await request(ticket.endpoint, { method: "POST", body: unsignedForm }), [400, 401, 403], "Cloudinary refuses an unsigned upload");
  const delivery = `https://res.cloudinary.com/${cloudName}/image`;
  const resource = `v${cloudPhoto.version}/${publicId}.png`;
  for (const path of [`authenticated/${resource}`, `authenticated/w_100/${resource}`, `upload/${resource}`]) {
    status(await request(`${delivery}/${path}`, {}), [401, 403, 404], "Cloudinary refuses unsigned image delivery");
  }

  const preview = `${uploadsPath}/${ticket.id}`;
  await image(await studio(preview, owner.token), "Owner can preview the uploaded photo");
  status(await studio(preview, other.token), [404], "Second user cannot preview the owner’s upload");

  const brief = { requestId: randomUUID(), prompt: `Upload smoke check ${randomUUID()}`,
    photo: { kind: "upload", id: ticket.id } };
  status(await studio(briefsPath, other.token, brief), [404], "Second user cannot attach the owner’s upload");
  status(await studio(briefsPath, owner.token, { ...brief, photo: { kind: "upload", id: randomUUID() } }),
    [404], "A missing upload does not create a chat");
  const [first, retry] = await Promise.all([studio(briefsPath, owner.token, brief), studio(briefsPath, owner.token, brief)]);
  status(first, [200], "Owner can save the verified photo and prompt");
  status(retry, [200], "Concurrent retry succeeds");
  const saved = savedSchema.parse(await first.json());
  assert.deepEqual(savedSchema.parse(await retry.json()), saved, "Concurrent retry must return the same chat, message, and photo.");

  const savedPath = `/studio/assets/${saved.photoId}`;
  await image(await studio(savedPath, owner.token), "Owner can read the saved photo");
  status(await studio(savedPath, other.token), [404], "Second user cannot read the saved photo");
  status(await studio(briefsPath, other.token, { ...brief, chatId: saved.chatId, photo: { kind: "saved", id: saved.photoId } }),
    [404], "Second user cannot attach the saved photo");
  const followUp = await studio(briefsPath, owner.token, { requestId: randomUUID(), chatId: saved.chatId,
    prompt: "Follow-up for the upload smoke check", photo: { kind: "saved", id: saved.photoId } });
  status(followUp, [200], "Owner can reuse the verified photo in the same chat");
  const reused = savedSchema.parse(await followUp.json());
  assert.equal(reused.chatId, saved.chatId);
  assert.equal(reused.photoId, saved.photoId);
  assert.notEqual(reused.messageId, saved.messageId);
  console.log("Upload access checks passed. One fixture chat and photo were saved for the owner.");
}

void checkUploads().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
