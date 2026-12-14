"use client";

import { useState } from "react";
import { Button } from "@/components/ui/controls";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import type { Chat } from "@/lib/data/studio/types";
import { deleteStudioChat, type StudioFetch } from "./requests";
import styles from "./studio.module.css";

export function DeleteChatDialog({ chat, studioFetch, onClose, onPending, onDeleted }: {
  chat: Chat;
  studioFetch: StudioFetch;
  onClose: () => void;
  onPending: () => void;
  onDeleted: () => void;
}) {
  const [pending, setPending] = useState(Boolean(chat.deletionPending));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function removeChat() {
    setBusy(true);
    setMessage("");
    try {
      for (let batch = 0; batch < 10; batch++) {
        const result = await deleteStudioChat(studioFetch, chat.id);
        if (result.status === "deleted") {
          onDeleted();
          return;
        }
        onPending();
        setPending(true);
        setMessage(result.message);
        if (!result.continueNow) return;
      }
      setMessage("Cleanup is still in progress. Choose Resume deletion to continue.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Couldn’t delete the chat. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return <ConfirmationDialog title={`Delete “${chat.title}”?`} description="This permanently removes the chat and its images. Your generation usage stays the same."
    busy={busy} message={message} onClose={onClose} closeLabel={pending ? "Close" : undefined}>
    <Button variant="secondary" className={styles.deleteChat} busy={busy} onClick={() => void removeChat()}>
      {pending ? "Resume deletion" : "Delete chat"}
    </Button>
  </ConfirmationDialog>;
}
