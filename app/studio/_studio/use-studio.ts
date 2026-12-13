"use client";

import { useEffect, useRef, useState } from "react";
import type { Brief, Generation, ProductPhoto, Ratio, StudioData } from "@/lib/data/studio/types";

type Draft = { prompt: string; photo?: ProductPhoto | null; error?: string; checkingPhoto?: boolean };
type Selection = { variationId?: string; ratio: Ratio };
const emptyDraft: Draft = { prompt: "" };
const initialSelection: Selection = { ratio: "Portrait" };
const photoTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const maxPhotoBytes = 10 * 1024 * 1024;
export const maxPromptLength = 500;

export function useStudio(data: StudioData) {
  const [chats, setChats] = useState(data.initialChats);
  const [chatId, setChatId] = useState(data.initialChatId);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [selections, setSelections] = useState<Record<string, Selection>>({});
  const attempts = useRef(new Map<string, AbortController>());
  const uploadUrls = useRef(new Set<string>());
  const photoChecks = useRef(new Map<string, string>());

  useEffect(() => {
    const activeAttempts = attempts.current;
    const activeUrls = uploadUrls.current;
    const activeChecks = photoChecks.current;
    return () => {
      activeAttempts.forEach(attempt => attempt.abort());
      activeAttempts.clear();
      activeChecks.clear();
      activeUrls.forEach(url => URL.revokeObjectURL(url));
      activeUrls.clear();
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
  const pending = latest?.status === "queued" || latest?.status === "running";

  function updateDraft(update: Partial<Draft>) {
    setDrafts(previous => ({ ...previous, [chatId]: { ...draft, ...previous[chatId], ...update } }));
  }

  function discardUrl(url: string) {
    URL.revokeObjectURL(url);
    uploadUrls.current.delete(url);
  }

  function discardDraftPhoto() {
    const pendingUrl = photoChecks.current.get(chatId);
    if (pendingUrl) discardUrl(pendingUrl);
    photoChecks.current.delete(chatId);
    if (typeof draft.photo?.src === "string" && uploadUrls.current.has(draft.photo.src)) {
      discardUrl(draft.photo.src);
    }
  }

  async function choosePhoto(file: File) {
    if (!photoTypes.has(file.type) || file.size > maxPhotoBytes || file.size === 0) {
      updateDraft({ error: "Choose a JPG, PNG or WebP image up to 10 MB." });
      return;
    }

    const previousCheck = photoChecks.current.get(chatId);
    if (previousCheck) discardUrl(previousCheck);
    const url = URL.createObjectURL(file);
    uploadUrls.current.add(url);
    photoChecks.current.set(chatId, url);
    updateDraft({ checkingPhoto: true, error: undefined });
    const image = new Image();
    image.src = url;
    try {
      await image.decode();
    } catch {
      discardUrl(url);
      if (photoChecks.current.get(chatId) === url) {
        photoChecks.current.delete(chatId);
        updateDraft({ checkingPhoto: false, error: "This image couldn’t be opened. Choose another photo." });
      }
      return;
    }

    if (photoChecks.current.get(chatId) !== url) return;
    photoChecks.current.delete(chatId);
    if (typeof draft.photo?.src === "string" && uploadUrls.current.has(draft.photo.src)) {
      discardUrl(draft.photo.src);
    }
    updateDraft({ photo: { src: url, name: file.name, alt: "Uploaded product photo" }, checkingPhoto: false, error: undefined });
  }

  function start(brief: Brief, retry: boolean) {
    if (attempts.current.has(chatId)) return;
    const controller = new AbortController();
    attempts.current.set(chatId, controller);
    const job: Generation = { id: crypto.randomUUID(), status: "queued", brief };
    const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
    const result = { id: job.id, role: "assistant" as const, time, text: "", generation: job };
    const prompt = { id: `${job.id}-prompt`, role: "user" as const, time, text: brief.prompt };

    setChats(previous => {
      const existing = previous.find(item => item.id === chatId);
      const title = existing?.title ?? brief.prompt.slice(0, 32);
      const updated = {
        id: chatId, title, time, photo: brief.photo,
        messages: [...(existing?.messages ?? []), ...(retry ? [] : [prompt]), result],
      };
      return [updated, ...previous.filter(item => item.id !== chatId)];
    });
    setSelections(previous => ({ ...previous, [chatId]: initialSelection }));

    function publish(state: Generation) {
      if (controller.signal.aborted || state.id !== job.id) return;
      setChats(previous => previous.map(item => item.id === chatId
        ? { ...item, messages: item.messages.map(message => message.id === job.id
          ? { ...message, generation: state } : message) }
        : item));
    }

    void data.generate(job, publish, controller.signal)
      .catch(() => publish({ ...job, status: "failed" }))
      .finally(() => {
        if (attempts.current.get(chatId) === controller) attempts.current.delete(chatId);
      });
  }

  function submit() {
    const prompt = draft.prompt.trim();
    if (pending || photoChecks.current.has(chatId) || !photo || !prompt || prompt.length > maxPromptLength) return;
    start({ prompt, photo, variationId: selected?.id }, false);
    updateDraft({ prompt: "", photo: undefined, error: undefined });
  }

  function retry(generation: Generation) {
    if (pending || generation.status !== "failed" || latest?.id !== generation.id) return;
    start(generation.brief, true);
  }

  function newChat() {
    if (!chat) {
      discardDraftPhoto();
      setDrafts(previous => ({ ...previous, [chatId]: emptyDraft }));
    }
    setChatId(crypto.randomUUID());
  }

  return {
    chats, chatId, chat, messages, draft, photo, latest, selected, selectedResult, pending,
    ratio: selection.ratio,
    canSubmit: Boolean(photo && draft.prompt.trim() && draft.prompt.length <= maxPromptLength && !pending && !draft.checkingPhoto),
    choosePhoto,
    removePhoto() {
      discardDraftPhoto();
      updateDraft({ photo: messages.length ? undefined : null, checkingPhoto: false, error: undefined });
    },
    setPrompt: (prompt: string) => updateDraft({ prompt }),
    openChat: setChatId,
    newChat,
    selectVariation(variationId: string) {
      setSelections(previous => ({ ...previous, [chatId]: { ...selection, variationId } }));
    },
    resize(ratio: Ratio) {
      setSelections(previous => ({ ...previous, [chatId]: { ...selection, ratio } }));
    },
    submit,
    retry,
  };
}
