"use client";

import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/controls";
import type { Chat } from "@/lib/data/studio/types";
import type { EditAction } from "@/lib/actions/ad-edits";
import { studioContextHeader, studioContextKey } from "@/lib/studio/scope";
import type { StudioUsage } from "@/lib/studio/usage";
import { Conversation } from "./conversation";
import { DeleteChatDialog } from "./delete-chat-dialog";
import { ChatHistory, StudioHeader } from "./navigation";
import { Preview } from "./results";
import type { StudioFetch } from "./requests";
import { useStudio } from "./use-studio";
import { useStudioUsage } from "./use-studio-usage";
import styles from "./studio.module.css";

export function Studio({ chats, context, inTeam, usage }: { chats: readonly Chat[]; context: string; inTeam: boolean; usage: StudioUsage | null }) {
  const { getToken, isLoaded, userId, orgId } = useAuth();
  const studioFetch: StudioFetch = useCallback(async (path, init) => {
    const token = await getToken();
    if (!token) throw new Error("Sign in again to use Studio.");
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${token}`);
    headers.set(studioContextHeader, context);
    return fetch(path, { ...init, headers });
  }, [context, getToken]);

  if (isLoaded && (!userId || studioContextKey({ userId, organizationId: orgId ?? null }) !== context)) {
    return <div className={styles.shell}>
      <p role="status">Your active team changed.</p>
      <Button variant="secondary" type="button" onClick={() => window.location.reload()}>Reload Studio</Button>
    </div>;
  }
  return <StudioWorkspace chats={chats} context={context} inTeam={inTeam} initialUsage={usage} studioFetch={studioFetch} />;
}

function StudioWorkspace({ chats, context, inTeam, initialUsage, studioFetch }: {
  chats: readonly Chat[];
  context: string;
  inTeam: boolean;
  initialUsage: StudioUsage | null;
  studioFetch: StudioFetch;
}) {
  const { usage, refreshUsage } = useStudioUsage(initialUsage, studioFetch);
  const studio = useStudio(chats, context, inTeam, studioFetch, usage, refreshUsage);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [resizeChat, setResizeChat] = useState<string>();
  const [deletingChat, setDeletingChat] = useState<Chat>();
  const historyButton = useRef<HTMLButtonElement>(null);
  const prompt = useRef<HTMLTextAreaElement>(null);
  const ratioPicker = useRef<HTMLDivElement>(null);
  const resizing = resizeChat === studio.chatId && Boolean(studio.selected);

  useEffect(() => {
    if (!resizing) return;
    const picker = ratioPicker.current;
    const activeRatio = picker?.querySelector<HTMLInputElement>("input:checked") ?? picker?.querySelector<HTMLInputElement>("input");
    activeRatio?.focus();
  }, [resizing]);

  function closeHistory() {
    if (!historyOpen) return;
    setHistoryOpen(false);
    historyButton.current?.focus();
  }

  function newChat() {
    setHistoryOpen(false);
    setResizeChat(undefined);
    studio.newChat();
    prompt.current?.focus();
  }

  function selectChat(id: string) {
    closeHistory();
    setResizeChat(undefined);
    studio.openChat(id);
  }

  function toggleResize() {
    setResizeChat(resizing ? undefined : studio.chatId);
  }

  function selectAction(action: EditAction | undefined) {
    studio.setAction(action);
    prompt.current?.focus();
  }

  return (
    <div className={styles.shell} onKeyDown={event => {
      if (event.key === "Escape" && !event.defaultPrevented && event.currentTarget.contains(event.target as Node)) {
        closeHistory();
      }
    }}>
      <StudioHeader historyOpen={historyOpen} historyButton={historyButton} toggleHistory={() => setHistoryOpen(!historyOpen)}
        usage={usage} refreshUsage={refreshUsage} />
      <main className={styles.layout} aria-label="AdPulse Studio">
        <ChatHistory chats={studio.chats} activeId={studio.chatId} open={historyOpen}
          onNew={newChat} onSelect={selectChat} onDelete={inTeam ? undefined : setDeletingChat} />
        <Conversation messages={studio.messages} context={context} selectedId={studio.selected?.id} selectedLabel={studio.selected?.label} action={studio.action}
          prompt={studio.draft.prompt} photo={studio.photo}
          error={studio.draft.error} uploading={studio.draft.uploading} saving={studio.draft.saving} pollErrors={studio.pollErrors}
          canSubmit={studio.canSubmit} resizing={resizing} promptRef={prompt} generationBlocked={studio.generationBlocked}
          variationCount={studio.variationCount} onVariationCount={usage?.variationsPerRequest === 4 ? studio.setVariationCount : undefined}
          onPhoto={studio.choosePhoto} onCancelUpload={studio.cancelUpload} onRemove={studio.removePhoto} onPrompt={studio.setPrompt}
          onSubmit={studio.submit} onSelect={studio.selectVariation} onRetry={studio.retry}
          onAction={selectAction} onResize={toggleResize} onNew={newChat} />
        <Preview key={studio.selected?.id ?? studio.chatId} selected={studio.selected} versions={studio.versions} selectionError={studio.selectionError}
          generationStatus={studio.previewStatus} ratio={studio.ratio} resizing={resizing} studioFetch={studioFetch}
          canSpendGeneration={Boolean(usage && usage.remaining > 0)} refreshUsage={refreshUsage}
          onSelect={studio.selectVariation} onEdit={() => selectAction("edit")}
          onResize={toggleResize} onRatio={studio.resize} ratioPicker={ratioPicker} />
      </main>
      {deletingChat && <DeleteChatDialog chat={deletingChat} studioFetch={studioFetch} onClose={() => setDeletingChat(undefined)}
        onPending={() => studio.markDeleting(deletingChat.id)} onDeleted={() => {
          studio.forgetChat(deletingChat.id);
          setDeletingChat(undefined);
          requestAnimationFrame(() => prompt.current?.focus());
        }} />}
    </div>
  );
}
