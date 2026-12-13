"use client";

import { useEffect, useRef, useState } from "react";
import type { Chat, ProductPhoto, Ratio, Variation } from "@/lib/data/studio/types";
import { maxPromptLength, photoFile, savedImagePath, type StudioSubmission } from "@/lib/studio/uploads";
import { isActiveVariation, variationLabel, type StudioVariation, type StudioVariations } from "@/lib/studio/variations";
import { readVariations, retryVariation, submitStudioBrief, uploadProductPhoto } from "./requests";

type Draft = {
  prompt: string;
  photo?: ProductPhoto | null;
  submission?: StudioSubmission;
  error?: string;
  uploading?: boolean;
  saving?: boolean;
};
type Selection = { variationId?: string; ratio?: Ratio };
const emptyDraft: Draft = { prompt: "" };
const statusOrder = { queued: 0, running: 1, succeeded: 2, failed: 2 } as const;

function latestVariation(current: StudioVariation, incoming: StudioVariation) {
  if (incoming.attempt > current.attempt) return incoming;
  if (incoming.attempt === current.attempt && statusOrder[incoming.status] > statusOrder[current.status]) return incoming;
  return current;
}

function updateVariations(chats: readonly Chat[], chatId: string, messageId: string, incoming: StudioVariations) {
  return chats.map(chat => chat.id !== chatId ? chat : { ...chat, messages: chat.messages.map(message => {
    if (message.id !== messageId) return message;
    const existing = message.variations;
    const variations: StudioVariations = existing
      ? [latestVariation(existing[0], incoming[0]), latestVariation(existing[1], incoming[1])] : incoming;
    return { ...message, variations };
  }) });
}

export function useStudio(initialChats: readonly Chat[]) {
  const [chats, setChats] = useState(initialChats);
  const [chatId, setChatId] = useState(initialChats[0]?.id ?? "draft");
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [selections, setSelections] = useState<Record<string, Selection>>({});
  const [pollErrors, setPollErrors] = useState<Record<string, string>>({});
  const uploads = useRef(new Map<string, AbortController>());
  const saves = useRef(new Map<string, AbortController>());
  const retryRequests = useRef(new Map<string, AbortController>());

  useEffect(() => {
    const activeUploads = uploads.current;
    const activeSaves = saves.current;
    const activeRetries = retryRequests.current;
    return () => {
      activeUploads.forEach(upload => upload.abort());
      activeSaves.forEach(save => save.abort());
      activeRetries.forEach(retry => retry.abort());
      activeUploads.clear();
      activeSaves.clear();
      activeRetries.clear();
    };
  }, []);

  const chat = chats.find(item => item.id === chatId);
  const messages = chat?.messages ?? [];
  const draft = drafts[chatId] ?? emptyDraft;
  const photo = draft.photo === undefined ? chat?.photo : draft.photo;
  const selection = selections[chatId] ?? { variationId: chat?.selectedAssetId };
  const latest = messages.findLast(message => message.variations || message.generation);
  const previewStatus = latest?.variations?.find(isActiveVariation)?.status
    ?? latest?.variations?.[0].status ?? latest?.generation?.status;
  const completed = messages.flatMap((message): { variations: readonly Variation[]; ratio: Ratio }[] => {
    if (message.variations) {
      const available = message.variations.flatMap(variation => variation.status === "succeeded" ? [{
        id: variation.assetId, label: variationLabel(variation.slot), alt: variationLabel(variation.slot),
        src: savedImagePath(variation.assetId),
      }] : []);
      return available.length ? [{ variations: available, ratio: "1:1" }] : [];
    }
    return message.generation?.status === "succeeded" ? [{ variations: message.generation.variations, ratio: "Portrait" }] : [];
  });
  const selectedResult = completed.find(group => group.variations.some(variation => variation.id === selection.variationId)) ?? completed.at(-1);
  const selectedGroup = selectedResult?.variations;
  const selected = selectedGroup?.find(variation => variation.id === selection.variationId) ?? selectedGroup?.[0];
  const canSubmit = Boolean(photo && draft.prompt.trim() && draft.prompt.trim().length <= maxPromptLength
    && !draft.saving && !draft.uploading);

  const activeMessages = messages.filter(message => message.variations?.some(isActiveVariation)).map(message => message.id).join(",");
  useEffect(() => {
    if (!activeMessages) return;
    const controller = new AbortController();
    const timers = new Map<string, number>();
    async function poll(messageId: string) {
      try {
        const variations = await readVariations(messageId, controller.signal);
        if (controller.signal.aborted) return;
        setChats(current => updateVariations(current, chatId, messageId, variations));
        setPollErrors(current => {
          if (!current[messageId]) return current;
          const next = { ...current };
          delete next[messageId];
          return next;
        });
      } catch (error) {
        if (controller.signal.aborted) return;
        setPollErrors(current => ({ ...current, [messageId]: error instanceof Error ? error.message : "Reconnecting…" }));
      }
      timers.set(messageId, window.setTimeout(() => { void poll(messageId); }, 2_000));
    }
    for (const messageId of activeMessages.split(",")) {
      timers.set(messageId, window.setTimeout(() => { void poll(messageId); }, 2_000));
    }
    return () => {
      controller.abort();
      timers.forEach(timer => window.clearTimeout(timer));
    };
  }, [activeMessages, chatId]);

  async function retry(messageId: string, attemptId: string) {
    if (retryRequests.current.has(attemptId)) throw new Error("This variation is already being retried.");
    const controller = new AbortController();
    retryRequests.current.set(attemptId, controller);
    try {
      const variations = await retryVariation(attemptId, controller.signal);
      if (!controller.signal.aborted) setChats(current => updateVariations(current, chatId, messageId, variations));
    } finally {
      retryRequests.current.delete(attemptId);
    }
  }

  function updateDraft(update: Partial<Draft>) {
    setDrafts(previous => ({ ...previous, [chatId]: { ...emptyDraft, ...previous[chatId], ...update } }));
  }

  function cancelUpload() {
    uploads.current.get(chatId)?.abort();
    uploads.current.delete(chatId);
    updateDraft({ uploading: false });
  }

  async function choosePhoto(file: File) {
    if (saves.current.has(chatId)) return;
    if (!photoFile.safeParse({ type: file.type, size: file.size }).success) {
      updateDraft({ error: "Choose a JPG, PNG or WebP photo up to 10 MB." });
      return;
    }

    cancelUpload();
    const controller = new AbortController();
    uploads.current.set(chatId, controller);
    updateDraft({ uploading: true, error: undefined });
    try {
      const uploaded = await uploadProductPhoto(file, controller.signal);
      if (!controller.signal.aborted) updateDraft({ photo: uploaded, submission: undefined });
    } catch (error) {
      if (!controller.signal.aborted) {
        updateDraft({ error: error instanceof Error ? error.message : "Couldn’t upload the photo. Try again." });
      }
    } finally {
      if (uploads.current.get(chatId) === controller) {
        uploads.current.delete(chatId);
        updateDraft({ uploading: false });
      }
    }
  }

  async function submit() {
    if (!canSubmit || !photo || saves.current.has(chatId) || uploads.current.has(chatId)) return;
    const pending: StudioSubmission = draft.submission ?? {
      requestId: crypto.randomUUID(),
      chatId: chat?.id,
      prompt: draft.prompt.trim(),
      photo: { kind: draft.photo ? "upload" : "saved", id: photo.id },
    };
    const controller = new AbortController();
    saves.current.set(chatId, controller);
    updateDraft({ saving: true, submission: pending, error: undefined });
    try {
      const saved = await submitStudioBrief(pending, controller.signal);
      if (controller.signal.aborted) return;
      const savedPhoto = { ...photo, id: saved.photoId, src: savedImagePath(saved.photoId) };
      setChats(previous => {
        const existing = previous.find(item => item.id === saved.chatId);
        const messages = existing?.messages ?? [];
        const message = { id: saved.messageId, role: "user" as const, time: saved.messageTime,
          text: pending.prompt, photo: savedPhoto, variations: saved.variations };
        const updated = { ...existing, id: saved.chatId, title: saved.title, time: saved.chatTime, photo: savedPhoto,
          messages: messages.some(item => item.id === message.id) ? messages : [...messages, message] };
        return [updated, ...previous.filter(item => item.id !== saved.chatId)];
      });
      setDrafts(previous => ({ ...previous, [chatId]: emptyDraft, [saved.chatId]: emptyDraft }));
      setChatId(current => current === chatId ? saved.chatId : current);
    } catch (error) {
      if (!controller.signal.aborted) {
        updateDraft({ saving: false, error: error instanceof Error ? error.message : "Couldn’t save your chat. Try again." });
      }
    } finally {
      if (saves.current.get(chatId) === controller) saves.current.delete(chatId);
    }
  }

  function newChat() {
    if (!chat && !saves.current.has(chatId)) {
      cancelUpload();
      setDrafts(previous => ({ ...previous, [chatId]: emptyDraft }));
    }
    setChatId(crypto.randomUUID());
  }

  return {
    chats, chatId, messages, draft, photo, previewStatus, selected, selectedGroup, canSubmit, pollErrors, retry,
    ratio: selection.ratio ?? selectedResult?.ratio ?? "Portrait",
    choosePhoto,
    cancelUpload,
    removePhoto() {
      if (saves.current.has(chatId)) return;
      cancelUpload();
      updateDraft({ photo: null, submission: undefined, error: undefined });
    },
    setPrompt: (prompt: string) => updateDraft({ prompt, submission: undefined, error: undefined }),
    openChat: setChatId,
    newChat,
    selectVariation(variationId: string) {
      setSelections(previous => ({ ...previous, [chatId]: { ...selection, variationId } }));
    },
    resize(ratio: Ratio) {
      setSelections(previous => ({ ...previous, [chatId]: { ...selection, ratio } }));
    },
    submit,
  };
}
