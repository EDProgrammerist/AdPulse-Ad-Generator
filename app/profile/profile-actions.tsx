"use client";

import { Show, useAuth, useClerk, useReverification } from "@clerk/nextjs";
import { isReverificationCancelledError } from "@clerk/nextjs/errors";
import { SubscriptionDetailsButton } from "@clerk/nextjs/experimental";
import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/controls";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { signInPath } from "@/lib/auth-routes";
import { deletionError, deletionResult } from "@/lib/deletion-result";
import styles from "./profile.module.css";

export function AccountAction({ children }: { children: ReactNode }) {
  const clerk = useClerk();
  return <Button variant="secondary" onClick={() => clerk.openUserProfile()}>{children}</Button>;
}

export function BillingAction({ children, primary }: { children: ReactNode; primary?: boolean }) {
  const router = useRouter();
  return <Show when="signed-in"><SubscriptionDetailsButton for="user" onSubscriptionCancel={() => router.refresh()}>
    <Button variant={primary ? "action" : "secondary"}>{children}</Button>
  </SubscriptionDetailsButton></Show>;
}

export function SignOutAction() {
  const { signOut } = useClerk();
  const { sessionId } = useAuth();
  return <Button variant="secondary" className={styles.signOut} onClick={() => void signOut({ sessionId: sessionId ?? undefined, redirectUrl: signInPath })}>
    <LogOut aria-hidden /> Sign Out
  </Button>;
}

export function RefreshProfile() {
  const router = useRouter();
  return <Button variant="secondary" onClick={() => router.refresh()}>Retry</Button>;
}

export function AccountDeletionAction({ pendingDeletion, userId }: { pendingDeletion: boolean; userId: string }) {
  const { getToken, sessionId } = useAuth();
  const { signOut } = useClerk();
  const trigger = useRef<HTMLButtonElement>(null);
  const [confirming, setConfirming] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(pendingDeletion);
  const [message, setMessage] = useState("");
  const deleteAccount = useReverification(async () => {
    const token = await getToken({ skipCache: true });
    return fetch("/api/profile/deletion", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token ?? ""}` },
      body: JSON.stringify({ confirmation: "DELETE", userId }),
      signal: AbortSignal.timeout(30_000),
    });
  });

  function closeConfirmation() {
    setConfirming(false);
    setConfirmation("");
    requestAnimationFrame(() => trigger.current?.focus());
  }

  async function submit() {
    if (busy || confirmation !== "DELETE") return;
    closeConfirmation();
    setBusy(true);
    setMessage("");
    try {
      for (let batch = 0; batch < 10; batch++) {
        const body: unknown = await deleteAccount();
        const parsed = deletionResult.safeParse(body);
        if (!parsed.success) throw new Error(deletionError.safeParse(body).data?.error ?? "Couldn’t delete your account. Try again.");
        const result = parsed.data;
        if (result.status === "deleted") {
          try {
            await signOut({ sessionId: sessionId ?? undefined, redirectUrl: signInPath });
          } finally {
            window.location.replace(signInPath);
          }
          return;
        }
        setPending(true);
        setMessage(result.message);
        if (!result.continueNow) return;
      }
      setMessage("Cleanup is still in progress. Choose Resume deletion to continue.");
    } catch (error) {
      if (!isReverificationCancelledError(error)) setMessage(error instanceof Error ? error.message : "Couldn’t delete your account. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return <div className={styles.deletionAction}>
    <Button ref={trigger} variant="secondary" className={styles.destructive} busy={busy} onClick={() => setConfirming(true)}>
      {pending ? "Resume deletion" : "Delete account"}
    </Button>
    {message && <p role="status">{message}</p>}
    {confirming && <ConfirmationDialog title="Delete your account?"
      description="This permanently removes your Personal chats and images. Your team chats stay with your teams."
      busy={false} message="" onClose={closeConfirmation}>
      <form className={styles.confirmAccount} onSubmit={event => { event.preventDefault(); void submit(); }}>
        <label>Type DELETE to confirm<input value={confirmation} onChange={event => setConfirmation(event.target.value)} autoComplete="off" /></label>
        <Button type="submit" variant="secondary" className={styles.destructive} disabled={confirmation !== "DELETE"}>Delete account</Button>
      </form>
    </ConfirmationDialog>}
  </div>;
}
