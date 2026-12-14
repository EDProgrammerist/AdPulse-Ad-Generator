"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { Button } from "./controls";
import styles from "./ui.module.css";

export function ConfirmationDialog({ title, description, busy, message, onClose, children, closeLabel }: {
  title: string;
  description: string;
  busy: boolean;
  message: string;
  onClose: () => void;
  children: ReactNode;
  closeLabel?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog ref={dialog} className={styles.confirmationDialog} aria-labelledby={titleId} aria-describedby={descriptionId}
      onKeyDown={event => { if (event.key === "Escape") event.stopPropagation(); }}
      onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
      <h2 id={titleId}>{title}</h2>
      <p id={descriptionId}>{description}</p>
      {message && <p role="status">{message}</p>}
      <div className={styles.confirmationActions}>
        <Button variant="secondary" disabled={busy} onClick={onClose} autoFocus>{closeLabel ?? "Cancel"}</Button>
        {children}
      </div>
    </dialog>
  );
}
