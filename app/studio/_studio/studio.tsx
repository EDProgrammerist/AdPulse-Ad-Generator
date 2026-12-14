"use client";

import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/controls";
import { exportImage } from "@/lib/data/studio/export-image";
import type { Chat } from "@/lib/data/studio/types";
import type { EditAction } from "@/lib/actions/ad-edits";
import { studioContextHeader, studioContextKey } from "@/lib/studio/scope";
import { Conversation } from "./conversation";
import { ChatHistory, StudioHeader } from "./navigation";
import { Preview } from "./results";
import type { StudioFetch } from "./requests";
import { useStudio } from "./use-studio";
import styles from "./studio.module.css";

export function Studio({ chats, context, inTeam }: { chats: readonly Chat[]; context: string; inTeam: boolean }) {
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
  return <StudioWorkspace chats={chats} context={context} inTeam={inTeam} studioFetch={studioFetch} />;
}

function StudioWorkspace({ chats, context, inTeam, studioFetch }: {
  chats: readonly Chat[];
  context: string;
  inTeam: boolean;
  studioFetch: StudioFetch;
}) {
  const studio = useStudio(chats, context, inTeam, studioFetch);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [resizeChat, setResizeChat] = useState<string>();
  const [downloadChat, setDownloadChat] = useState<string>();
  const [exportError, setExportError] = useState<{ chatId: string; message: string }>();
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

  async function download() {
    if (!studio.selected || downloadChat) return;
    const chatId = studio.chatId;
    const ratio = studio.ratio;
    setDownloadChat(chatId);
    setExportError(undefined);
    try {
      const blob = await exportImage(studio.selected, ratio);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `adpulse-${studio.selected.id}-${ratio.toLowerCase().replace(":", "x")}.png`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setExportError({ chatId, message: "Couldn’t prepare the PNG. Try downloading again." });
    } finally {
      setDownloadChat(undefined);
    }
  }

  return (
    <div className={styles.shell} onKeyDown={event => {
      if (event.key === "Escape" && !event.defaultPrevented && event.currentTarget.contains(event.target as Node)) {
        closeHistory();
      }
    }}>
      <StudioHeader historyOpen={historyOpen} historyButton={historyButton} toggleHistory={() => setHistoryOpen(!historyOpen)} />
      <main className={styles.layout} aria-label="AdPulse Studio">
        <ChatHistory chats={studio.chats} activeId={studio.chatId} open={historyOpen}
          onNew={newChat} onSelect={selectChat} />
        <Conversation messages={studio.messages} context={context} selectedId={studio.selected?.id} selectedLabel={studio.selected?.label} action={studio.action}
          prompt={studio.draft.prompt} photo={studio.photo}
          error={studio.draft.error} uploading={studio.draft.uploading} saving={studio.draft.saving} pollErrors={studio.pollErrors}
          canSubmit={studio.canSubmit} resizing={resizing} promptRef={prompt}
          onPhoto={studio.choosePhoto} onCancelUpload={studio.cancelUpload} onRemove={studio.removePhoto} onPrompt={studio.setPrompt}
          onSubmit={studio.submit} onSelect={studio.selectVariation} onRetry={studio.retry}
          onAction={selectAction} onResize={toggleResize} onNew={newChat} />
        <Preview selected={studio.selected} versions={studio.versions} selectionError={studio.selectionError}
          generationStatus={studio.previewStatus} ratio={studio.ratio} resizing={resizing} downloading={Boolean(downloadChat)}
          downloadError={exportError?.chatId === studio.chatId ? exportError.message : ""}
          onSelect={studio.selectVariation} onEdit={() => selectAction("edit")}
          onResize={toggleResize} onRatio={studio.resize} onDownload={download} ratioPicker={ratioPicker} />
      </main>
    </div>
  );
}
