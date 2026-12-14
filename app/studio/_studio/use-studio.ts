"use client";

import { useEffect, useRef, useState } from "react";
import type { EditAction, EditStatus, EditSubmission } from "@/lib/actions/ad-edits";
import type { Chat, Message, ProductPhoto, Ratio } from "@/lib/data/studio/types";
import { standardChatHistoryLimit } from "@/lib/plans";
import { maxPromptLength, photoFile, savedImagePath, type StudioSubmission } from "@/lib/studio/uploads";
import type { StudioUsage } from "@/lib/studio/usage";
import { defaultVariationCount, isActiveVariation, type StudioVariation, type StudioVariations, type VariationCount } from "@/lib/studio/variations";
import { readVariations, retryVariation, saveSelection, submitStudioBrief, submitStudioEdit, uploadProductPhoto, type StudioFetch } from "./requests";
import { resultGroups, studioVersions } from "./versions";

type Draft = {
  prompt: string;
  photo?: ProductPhoto | null;
  submission?: StudioSubmission;
  editSubmission?: EditSubmission;
  action?: EditAction;
  variationCount?: VariationCount;
  error?: string;
  uploading?: boolean;
  saving?: boolean;
};
const emptyDraft: Draft = { prompt: "" };
const statusOrder = { queued: 0, running: 1, succeeded: 2, failed: 2 } as const;

function latestVariation(current: StudioVariation, incoming: StudioVariation) {
  if (incoming.attempt > current.attempt) return incoming;
  if (incoming.attempt === current.attempt && statusOrder[incoming.status] > statusOrder[current.status]) return incoming;
  return current;
}

function applyEditSelection(chat: Chat, edit: EditStatus, allowSelection: boolean) {
  if (!allowSelection) return chat;
  if (!chat.selectedAssetId && edit.selectedAssetId === edit.sourceAssetId) {
    return { ...chat, selectedAssetId: edit.sourceAssetId };
  }
  if (edit.attempt.status === "succeeded" && edit.selectedAssetId === edit.attempt.assetId
    && (!chat.selectedAssetId || chat.selectedAssetId === edit.sourceAssetId)) {
    return { ...chat, selectedAssetId: edit.attempt.assetId };
  }
  return chat;
}

function updateVariations(chats: readonly Chat[], chatId: string, messageId: string, incoming: StudioVariations | EditStatus,
  allowSelection: boolean) {
  return chats.map(chat => {
    if (chat.id !== chatId) return chat;
    const messages = chat.messages.map(message => {
      if (message.id !== messageId) return message;
      if (!Array.isArray(incoming)) {
        if (message.edit && latestVariation(message.edit.attempt, incoming.attempt) === message.edit.attempt) return message;
        return { ...message, edit: incoming };
      }
      const existing = message.variations;
      if (!existing || existing.length !== incoming.length) return { ...message, variations: incoming };
      const first = latestVariation(existing[0], incoming[0]);
      const second = latestVariation(existing[1], incoming[1]);
      const variations: StudioVariations = existing.length === 4 && incoming.length === 4
        ? [first, second, latestVariation(existing[2], incoming[2]), latestVariation(existing[3], incoming[3])]
        : [first, second];
      return { ...message, variations };
    });
    const updated = { ...chat, messages };
    if (Array.isArray(incoming) || messages.find(message => message.id === messageId)?.edit !== incoming) return updated;
    return applyEditSelection(updated, incoming, allowSelection);
  });
}

export function useStudio(initialChats: readonly Chat[], context: string, inTeam: boolean, studioFetch: StudioFetch,
  usage: StudioUsage | null, refreshUsage: () => void) {
  const [chats, setChats] = useState(initialChats);
  const [chatId, setChatId] = useState(initialChats[0]?.id ?? "draft");
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [ratios, setRatios] = useState<Record<string, Ratio>>({});
  const [selectionErrors, setSelectionErrors] = useState<Record<string, string>>({});
  const [pollErrors, setPollErrors] = useState<Record<string, string>>({});
  const uploads = useRef(new Map<string, AbortController>());
  const saves = useRef(new Map<string, AbortController>());
  const retryRequests = useRef(new Map<string, AbortController>());
  const selectionWrites = useRef(new Map<string, Promise<void>>());
  const selectionRevisions = useRef(new Map<string, number>());
  const observedRefunds = useRef(new Set<string>());

  useEffect(() => {
    const activeUploads = uploads.current;
    const activeSaves = saves.current;
    const activeRetries = retryRequests.current;
    const activeSelectionRevisions = selectionRevisions.current;
    return () => {
      activeUploads.forEach(upload => upload.abort());
      activeSaves.forEach(save => save.abort());
      activeRetries.forEach(retry => retry.abort());
      activeUploads.clear();
      activeSaves.clear();
      activeRetries.clear();
      activeSelectionRevisions.clear();
    };
  }, []);

  const visibleChats = usage?.fullChatHistory ? chats : chats.filter((chat, index) => index < standardChatHistoryLimit || chat.deletionPending);
  const chat = visibleChats.find(item => item.id === chatId);
  const messages = chat?.messages ?? [];
  const draft = drafts[chatId] ?? emptyDraft;
  const photo = draft.photo === undefined ? chat?.photo : draft.photo;
  const latest = messages.findLast(message => message.edit || message.variations || message.generation);
  const previewStatus = latest?.edit?.attempt.status ?? latest?.variations?.find(isActiveVariation)?.status
    ?? latest?.variations?.[0].status ?? latest?.generation?.status;
  const completed = resultGroups(messages, context);
  const versions = studioVersions(completed);
  const selectedResult = completed.find(group => group.variations.some(variation => variation.id === chat?.selectedAssetId)) ?? completed.at(-1);
  const selected = versions.find(version => version.id === chat?.selectedAssetId)
    ?? versions.find(version => version.id === selectedResult?.variations[0]?.id);
  const action = draft.action;
  const variationCount = usage?.variationsPerRequest === 4
    ? draft.variationCount ?? (usage.remaining >= 4 ? 4 : defaultVariationCount)
    : defaultVariationCount;
  const cost = action ? 1 : variationCount;
  const generationBlocked = chat?.deletionPending ? "Chat deletion is in progress." : usage?.generationBlocked
    ?? (usage && usage.remaining < cost ? "You don’t have enough generations left for this request." : undefined);
  const allowance = usage && (!generationBlocked || (action ? draft.editSubmission : draft.submission));
  const canSubmit = Boolean((action ? selected : photo) && draft.prompt.trim() && draft.prompt.trim().length <= maxPromptLength
    && allowance && !chat?.deletionPending && !draft.saving && !draft.uploading);

  const activeMessages = messages.filter(message => message.edit ? isActiveVariation(message.edit.attempt)
    : message.variations?.some(isActiveVariation)).map(message => message.id).join(",");
  useEffect(() => {
    if (!activeMessages) return;
    const controller = new AbortController();
    const timers = new Map<string, number>();
    async function poll(messageId: string) {
      const revision = selectionRevisions.current.get(chatId);
      try {
        const variations = await readVariations(studioFetch, messageId, controller.signal);
        if (controller.signal.aborted) return;
        const failed = (Array.isArray(variations) ? variations : [variations.attempt])
          .filter(attempt => attempt.status === "failed" && !observedRefunds.current.has(attempt.attemptId));
        if (failed.length) {
          failed.forEach(attempt => observedRefunds.current.add(attempt.attemptId));
          refreshUsage();
        }
        const allowSelection = revision === selectionRevisions.current.get(chatId) && !selectionWrites.current.has(chatId);
        setChats(current => updateVariations(current, chatId, messageId, variations, allowSelection));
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
  }, [activeMessages, chatId, refreshUsage, studioFetch]);

  async function retry(messageId: string, attemptId: string) {
    if (retryRequests.current.has(attemptId)) throw new Error("This variation is already being retried.");
    const controller = new AbortController();
    retryRequests.current.set(attemptId, controller);
    const revision = selectionRevisions.current.get(chatId);
    try {
      const variations = await retryVariation(studioFetch, attemptId, controller.signal);
      const allowSelection = revision === selectionRevisions.current.get(chatId) && !selectionWrites.current.has(chatId);
      if (!controller.signal.aborted) {
        setChats(current => updateVariations(current, chatId, messageId, variations, allowSelection));
        refreshUsage();
      }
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
    if (chat?.deletionPending || saves.current.has(chatId)) return;
    if (!photoFile.safeParse({ type: file.type, size: file.size }).success) {
      updateDraft({ error: "Choose a JPG, PNG or WebP photo up to 10 MB." });
      return;
    }

    cancelUpload();
    const controller = new AbortController();
    uploads.current.set(chatId, controller);
    updateDraft({ uploading: true, error: undefined });
    try {
      const uploaded = await uploadProductPhoto(studioFetch, context, file, controller.signal);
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
    if (!canSubmit || saves.current.has(chatId) || uploads.current.has(chatId)) return;
    if (action && selected && chat) {
      await submitEdit(action, selected.id);
      return;
    }
    if (!photo) return;
    const pending: StudioSubmission = draft.submission ?? {
      requestId: crypto.randomUUID(),
      chatId: chat?.id,
      prompt: draft.prompt.trim(),
      photo: { kind: draft.photo ? "upload" : "saved", id: photo.id },
      variationCount,
    };
    const controller = new AbortController();
    saves.current.set(chatId, controller);
    updateDraft({ saving: true, submission: pending, error: undefined });
    try {
      const saved = await submitStudioBrief(studioFetch, pending, controller.signal);
      if (controller.signal.aborted) return;
      refreshUsage();
      const savedPhoto = { ...photo, id: saved.photoId, src: savedImagePath(saved.photoId, context) };
      setChats(previous => {
        const existing = previous.find(item => item.id === saved.chatId);
        const messages = existing?.messages ?? [];
        const message = { id: saved.messageId, role: "user" as const, author: inTeam ? "You" : undefined, time: saved.messageTime,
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

  async function submitEdit(action: EditAction, sourceAssetId: string) {
    const prior = draft.editSubmission;
    const pending = prior?.sourceAssetId === sourceAssetId ? prior : {
      chatId, sourceAssetId, action, prompt: draft.prompt.trim(), requestId: crypto.randomUUID(),
    };
    const controller = new AbortController();
    const revision = selectionRevisions.current.get(chatId);
    saves.current.set(chatId, controller);
    updateDraft({ saving: true, editSubmission: pending, error: undefined });
    try {
      await selectionWrites.current.get(chatId)?.catch(() => undefined);
      if (controller.signal.aborted) return;
      const saved = await submitStudioEdit(studioFetch, pending, controller.signal);
      if (controller.signal.aborted) return;
      refreshUsage();
      const allowSelection = revision === selectionRevisions.current.get(chatId) && !selectionWrites.current.has(chatId);
      setChats(previous => {
        const existing = previous.find(item => item.id === chatId);
        if (!existing) return previous;
        const message: Message = { id: saved.messageId, role: "user", author: inTeam ? "You" : undefined,
          time: saved.messageTime, text: pending.prompt, edit: saved.edit };
        if (existing.messages.some(item => item.id === message.id)) {
          return updateVariations(previous, chatId, message.id, saved.edit, allowSelection);
        }
        const updated = applyEditSelection({ ...existing, time: saved.chatTime, messages: [...existing.messages, message] }, saved.edit, allowSelection);
        return [updated, ...previous.filter(item => item.id !== chatId)];
      });
      updateDraft({ prompt: "", editSubmission: undefined, saving: false });
    } catch (error) {
      if (!controller.signal.aborted) updateDraft({ saving: false, error: error instanceof Error ? error.message : "Couldn’t save the edit. Try again." });
    } finally {
      if (saves.current.get(chatId) === controller) saves.current.delete(chatId);
    }
  }

  function selectVariation(assetId: string) {
    if (chat?.deletionPending) return;
    const revision = (selectionRevisions.current.get(chatId) ?? 0) + 1;
    selectionRevisions.current.set(chatId, revision);
    setChats(previous => previous.map(item => item.id === chatId ? { ...item, selectedAssetId: assetId } : item));
    setSelectionErrors(previous => ({ ...previous, [chatId]: "" }));
    const previous = selectionWrites.current.get(chatId);
    const write = (async () => {
      await previous?.catch(() => undefined);
      if (selectionRevisions.current.get(chatId) !== revision) return;
      await saveSelection(studioFetch, chatId, assetId, AbortSignal.timeout(25_000));
    })();
    selectionWrites.current.set(chatId, write);
    void write.catch((error: unknown) => {
      if (selectionRevisions.current.get(chatId) === revision) setSelectionErrors(previous => ({ ...previous,
        [chatId]: error instanceof Error ? error.message : "Couldn’t save your selection.",
      }));
    }).finally(() => {
      if (selectionWrites.current.get(chatId) === write) selectionWrites.current.delete(chatId);
    });
  }

  function newChat() {
    if (!chat && !saves.current.has(chatId)) {
      cancelUpload();
      setDrafts(previous => ({ ...previous, [chatId]: emptyDraft }));
    }
    setChatId(crypto.randomUUID());
  }

  return {
    chats: visibleChats, chatId, messages, draft, photo, previewStatus, selected, versions, canSubmit, pollErrors, retry, action, generationBlocked, variationCount,
    selectionError: selectionErrors[chatId], ratio: (selected && ratios[selected.id]) || selectedResult?.ratio || "Portrait",
    choosePhoto,
    cancelUpload,
    removePhoto() {
      if (saves.current.has(chatId)) return;
      cancelUpload();
      updateDraft({ photo: null, submission: undefined, error: undefined });
    },
    setPrompt: (prompt: string) => updateDraft({ prompt, submission: undefined, editSubmission: undefined, error: undefined }),
    setVariationCount(count: VariationCount) {
      if (!saves.current.has(chatId) && count !== variationCount) updateDraft({ variationCount: count, submission: undefined, error: undefined });
    },
    setAction(next: EditAction | undefined) {
      if (!saves.current.has(chatId) && action !== next) updateDraft({ action: next, editSubmission: undefined, error: undefined });
    },
    openChat: setChatId,
    newChat,
    markDeleting(id: string) {
      setChats(previous => previous.map(item => item.id === id ? { ...item, deletionPending: true } : item));
    },
    forgetChat(id: string) {
      uploads.current.get(id)?.abort();
      saves.current.get(id)?.abort();
      setChats(previous => previous.filter(item => item.id !== id));
      const nextId = visibleChats.find(item => item.id !== id)?.id ?? "draft";
      setChatId(current => current === id ? nextId : current);
      setDrafts(previous => {
        const next = { ...previous };
        delete next[id];
        return next;
      });
    },
    selectVariation,
    resize(ratio: Ratio) {
      if (selected) setRatios(previous => ({ ...previous, [selected.id]: ratio }));
    },
    submit,
  };
}
