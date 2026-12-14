import { z } from "zod";
import { editStatus, savedEdit, type EditSubmission } from "@/lib/actions/ad-edits";
import { deletionResult } from "@/lib/deletion-result";
import type { Ratio } from "@/lib/data/studio/types";
import { downloadFilename, fillStatus, previewDetails, savedHeadline, type FillRequest } from "@/lib/studio/preview";
import { draftImagePath, savedSubmission, uploadTicket, type StudioSubmission } from "@/lib/studio/uploads";
import { studioVariations } from "@/lib/studio/variations";

const studioError = z.object({ error: z.string() });
const uploadResult = z.object({ public_id: z.string(), resource_type: z.literal("image"), type: z.literal("authenticated") });
const studioStatus = z.union([studioVariations, editStatus]);
const savedSelection = z.object({ assetId: z.uuid() });

export type StudioFetch = (path: string, init: RequestInit) => Promise<Response>;

function postStudio(studioFetch: StudioFetch, path: string, payload: unknown, signal: AbortSignal, errorMessage: string) {
  return writeStudio(studioFetch, path, "POST", payload, signal, errorMessage);
}

async function writeStudio(studioFetch: StudioFetch, path: string, method: "POST" | "PATCH", payload: unknown, signal: AbortSignal, errorMessage: string) {
  const response = await studioFetch(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.any([signal, AbortSignal.timeout(25_000)]),
  }).catch(() => { throw new Error(errorMessage); });
  if (!response.headers.get("Content-Type")?.startsWith("application/json")) throw new Error(errorMessage);
  const result: unknown = await response.json().catch(() => { throw new Error(errorMessage); });
  if (!response.ok) throw new Error(studioError.safeParse(result).data?.error ?? errorMessage);
  return result;
}

export async function deleteStudioChat(studioFetch: StudioFetch, chatId: string) {
  const response = await studioFetch(`/api/studio/chats/${chatId}`, { method: "DELETE", signal: AbortSignal.timeout(30_000) });
  const result: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(studioError.safeParse(result).data?.error ?? "Couldn’t delete the chat. Refresh Studio or try again.");
  return deletionResult.parse(result);
}

export async function uploadProductPhoto(studioFetch: StudioFetch, context: string, file: File, signal: AbortSignal) {
  try {
    const bitmap = await createImageBitmap(file);
    bitmap.close();
  } catch {
    throw new Error("This photo couldn’t be opened. Choose another photo.");
  }
  const failure = "Couldn’t upload the photo. Choose it again to retry.";
  const ticket = uploadTicket.safeParse(await postStudio(studioFetch, "/api/studio/uploads", {
    type: file.type,
    size: file.size,
  }, signal, failure));
  if (!ticket.success) throw new Error(failure);

  const { id, endpoint, fields } = ticket.data;
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  form.set("file", file, "product-photo");
  const response = await fetch(endpoint, {
    method: "POST",
    body: form,
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(60_000)]),
  }).catch(() => { throw new Error(failure); });
  if (!response.ok) throw new Error(failure);
  const result = uploadResult.safeParse(await response.json().catch(() => null));
  if (!result.success || result.data.public_id !== fields.public_id) throw new Error(failure);

  return { id, src: draftImagePath(id, context), name: file.name, alt: "Uploaded product photo" };
}

export async function submitStudioBrief(studioFetch: StudioFetch, submission: StudioSubmission, signal: AbortSignal) {
  const failure = "Couldn’t save your chat. Try again.";
  const saved = savedSubmission.safeParse(await postStudio(studioFetch, "/api/studio/briefs", submission, signal, failure));
  if (!saved.success) throw new Error(failure);
  return saved.data;
}

export async function readVariations(studioFetch: StudioFetch, messageId: string, signal: AbortSignal) {
  const failure = "Couldn’t update image status. Reconnecting…";
  const response = await studioFetch(`/api/studio/briefs/${messageId}`, {
    cache: "no-store", signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
  }).catch(() => { throw new Error(failure); });
  const result = studioStatus.safeParse(response.ok ? await response.json().catch(() => null) : null);
  if (!result.success) throw new Error(failure);
  return result.data;
}

export async function retryVariation(studioFetch: StudioFetch, attemptId: string, signal: AbortSignal) {
  const failure = "Couldn’t retry this request. Try again.";
  const result = studioStatus.safeParse(await postStudio(studioFetch, `/api/studio/generations/${attemptId}/retry`, {}, signal, failure));
  if (!result.success) throw new Error(failure);
  return result.data;
}

export async function submitStudioEdit(studioFetch: StudioFetch, submission: EditSubmission, signal: AbortSignal) {
  const failure = "Couldn’t save the edit. Try again.";
  const result = savedEdit.safeParse(await postStudio(studioFetch, "/api/studio/edits", submission, signal, failure));
  if (!result.success) throw new Error(failure);
  return result.data;
}

export async function saveSelection(studioFetch: StudioFetch, chatId: string, assetId: string, signal: AbortSignal) {
  const failure = "Couldn’t save the selected version. Select it again to retry.";
  const result = savedSelection.safeParse(await postStudio(studioFetch, "/api/studio/selection", { chatId, assetId }, signal, failure));
  if (!result.success || result.data.assetId !== assetId) throw new Error(failure);
}

function previewPath(assetId: string) {
  return `/api/studio/preview/${assetId}`;
}

export async function readPreview(studioFetch: StudioFetch, assetId: string, signal: AbortSignal) {
  const failure = "Couldn’t load the preview details. Try again.";
  const response = await studioFetch(previewPath(assetId), {
    cache: "no-store", signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
  }).catch(() => { throw new Error(failure); });
  const result = previewDetails.safeParse(response.ok ? await response.json().catch(() => null) : null);
  if (!result.success) throw new Error(failure);
  return result.data;
}

export async function readPreviewImage(studioFetch: StudioFetch, assetId: string, ratio: Ratio, signal: AbortSignal) {
  const failure = "Couldn’t render this preview. Try again.";
  const query = new URLSearchParams({ ratio });
  const response = await studioFetch(`${previewPath(assetId)}/image?${query}`, {
    cache: "no-store", signal: AbortSignal.any([signal, AbortSignal.timeout(55_000)]),
  }).catch(() => { throw new Error(failure); });
  if (!response.ok || response.headers.get("Content-Type") !== "image/png") throw new Error(failure);
  const filename = downloadFilename.safeParse(/^attachment; filename="([^"]+)"$/.exec(response.headers.get("Content-Disposition") ?? "")?.[1]);
  if (!filename.success) throw new Error(failure);
  const blob = await response.blob();
  if (!blob.size) throw new Error(failure);
  return { blob, filename: filename.data };
}

export async function updateHeadline(studioFetch: StudioFetch, assetId: string, headline: string, signal: AbortSignal) {
  const failure = "Couldn’t save the headline. Try again.";
  const result = savedHeadline.safeParse(await writeStudio(studioFetch, previewPath(assetId), "PATCH", { headline }, signal, failure));
  if (!result.success) throw new Error(failure);
  return result.data;
}

export async function requestFill(studioFetch: StudioFetch, assetId: string, submission: FillRequest, signal: AbortSignal) {
  const failure = "Couldn’t request the landscape image. Try again.";
  const result = fillStatus.safeParse(await postStudio(studioFetch, previewPath(assetId), submission, signal, failure));
  if (!result.success) throw new Error(failure);
  return result.data;
}
