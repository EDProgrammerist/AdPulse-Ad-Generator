"use client";

import { useEffect, useRef, useState } from "react";
import type { Chat, ProductPhoto, Ratio } from "@/lib/data/studio/types";
import { maxPromptLength, photoFile, savedImagePath, type StudioSubmission } from "@/lib/studio/uploads";
import { submitStudioBrief, uploadProductPhoto } from "./requests";

type Draft = {
  prompt: string;
  photo?: ProductPhoto | null;
  submission?: StudioSubmission;
  error?: string;
  uploading?: boolean;
  saving?: boolean;
  saved?: boolean;
};
type Selection = { variationId?: string; ratio: Ratio };
const emptyDraft: Draft = { prompt: "" };
const initialSelection: Selection = { ratio: "Portrait" };

export function useStudio(initialChats: readonly Chat[]) {
  const [chats, setChats] = useState(initialChats);
  const [chatId, setChatId] = useState(initialChats[0]?.id ?? "draft");
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [selections, setSelections] = useState<Record<string, Selection>>({});
  const uploads = useRef(new Map<string, AbortController>());
  const saves = useRef(new Map<string, AbortController>());

  useEffect(() => {
    const activeUploads = uploads.current;
    const activeSaves = saves.current;
    return () => {
      activeUploads.forEach(upload => upload.abort());
      activeSaves.forEach(save => save.abort());
      activeUploads.clear();
      activeSaves.clear();
    };
  }, []);

  const chat = chats.find(item => item.id === chatId);
  const messages = chat?.messages ?? [];
  const draft = drafts[chatId] ?? emptyDraft;
  const photo = draft.photo === undefined ? chat?.photo : draft.photo;
  const selection = selections[chatId] ?? { ...initialSelection, variationId: chat?.selectedAssetId };
  const latest = messages.findLast(message => message.generation)?.generation;
  const completed = messages.flatMap(message =>
    message.generation?.status === "succeeded" ? [message.generation] : []);
  const selectedResult = completed.find(result =>
    result.variations.some(variation => variation.id === selection.variationId))
    ?? (latest?.status === "succeeded" ? latest : undefined);
  const selected = selectedResult?.variations.find(variation => variation.id === selection.variationId)
    ?? selectedResult?.variations[0];
  const canSubmit = Boolean(photo && draft.prompt.trim() && draft.prompt.trim().length <= maxPromptLength
    && !draft.saving && !draft.uploading);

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
      updateDraft({ error: "Choose a JPG, PNG or WebP photo up to 10 MB.", saved: false });
      return;
    }

    cancelUpload();
    const controller = new AbortController();
    uploads.current.set(chatId, controller);
    updateDraft({ uploading: true, error: undefined, saved: false });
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
    updateDraft({ saving: true, submission: pending, error: undefined, saved: false });
    try {
      const saved = await submitStudioBrief(pending, controller.signal);
      if (controller.signal.aborted) return;
      const savedPhoto = { ...photo, id: saved.photoId, src: savedImagePath(saved.photoId) };
      setChats(previous => {
        const existing = previous.find(item => item.id === saved.chatId);
        const messages = existing?.messages ?? [];
        const message = { id: saved.messageId, role: "user" as const, time: saved.messageTime,
          text: pending.prompt, photo: savedPhoto };
        const updated = { ...existing, id: saved.chatId, title: saved.title, time: saved.chatTime, photo: savedPhoto,
          messages: messages.some(item => item.id === message.id) ? messages : [...messages, message] };
        return [updated, ...previous.filter(item => item.id !== saved.chatId)];
      });
      setDrafts(previous => ({ ...previous, [chatId]: emptyDraft, [saved.chatId]: { ...emptyDraft, saved: true } }));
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
    chats, chatId, messages, draft, photo, latest, selected, selectedResult, canSubmit,
    ratio: selection.ratio,
    choosePhoto,
    cancelUpload,
    removePhoto() {
      if (saves.current.has(chatId)) return;
      cancelUpload();
      updateDraft({ photo: null, submission: undefined, error: undefined, saved: false });
    },
    setPrompt: (prompt: string) => updateDraft({ prompt, submission: undefined, saved: false, error: undefined }),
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
