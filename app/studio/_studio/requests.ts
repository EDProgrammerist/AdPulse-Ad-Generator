import { z } from "zod";
import { editStatus, savedEdit, type EditSubmission } from "@/lib/actions/ad-edits";
import { draftImagePath, savedSubmission, uploadTicket, type StudioSubmission } from "@/lib/studio/uploads";
import { studioVariations } from "@/lib/studio/variations";

const studioError = z.object({ error: z.string() });
const uploadResult = z.object({ public_id: z.string(), resource_type: z.literal("image"), type: z.literal("authenticated") });
const studioStatus = z.union([studioVariations, editStatus]);
const savedSelection = z.object({ assetId: z.uuid() });

async function postStudio(path: string, payload: unknown, signal: AbortSignal, errorMessage: string) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.any([signal, AbortSignal.timeout(25_000)]),
  }).catch(() => { throw new Error(errorMessage); });
  if (!response.headers.get("Content-Type")?.startsWith("application/json")) throw new Error(errorMessage);
  const result: unknown = await response.json().catch(() => { throw new Error(errorMessage); });
  if (!response.ok) throw new Error(studioError.safeParse(result).data?.error ?? errorMessage);
  return result;
}

export async function uploadProductPhoto(file: File, signal: AbortSignal) {
  try {
    const bitmap = await createImageBitmap(file);
    bitmap.close();
  } catch {
    throw new Error("This photo couldn’t be opened. Choose another photo.");
  }
  const failure = "Couldn’t upload the photo. Choose it again to retry.";
  const ticket = uploadTicket.safeParse(await postStudio("/api/studio/uploads", {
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

  return { id, src: draftImagePath(id), name: file.name, alt: "Uploaded product photo" };
}

export async function submitStudioBrief(submission: StudioSubmission, signal: AbortSignal) {
  const failure = "Couldn’t save your chat. Try again.";
  const saved = savedSubmission.safeParse(await postStudio("/api/studio/briefs", submission, signal, failure));
  if (!saved.success) throw new Error(failure);
  return saved.data;
}

export async function readVariations(messageId: string, signal: AbortSignal) {
  const failure = "Couldn’t update image status. Reconnecting…";
  const response = await fetch(`/api/studio/briefs/${messageId}`, {
    cache: "no-store", signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
  }).catch(() => { throw new Error(failure); });
  const result = studioStatus.safeParse(response.ok ? await response.json().catch(() => null) : null);
  if (!result.success) throw new Error(failure);
  return result.data;
}

export async function retryVariation(attemptId: string, signal: AbortSignal) {
  const failure = "Couldn’t retry this request. Try again.";
  const result = studioStatus.safeParse(await postStudio(`/api/studio/generations/${attemptId}/retry`, {}, signal, failure));
  if (!result.success) throw new Error(failure);
  return result.data;
}

export async function submitStudioEdit(submission: EditSubmission, signal: AbortSignal) {
  const failure = "Couldn’t save the edit. Try again.";
  const result = savedEdit.safeParse(await postStudio("/api/studio/edits", submission, signal, failure));
  if (!result.success) throw new Error(failure);
  return result.data;
}

export async function saveSelection(chatId: string, assetId: string, signal: AbortSignal) {
  const failure = "Couldn’t save the selected version. Select it again to retry.";
  const result = savedSelection.safeParse(await postStudio("/api/studio/selection", { chatId, assetId }, signal, failure));
  if (!result.success || result.data.assetId !== assetId) throw new Error(failure);
}
