"use client";

import { useAuth, useClerk, useOrganizationList } from "@clerk/nextjs";
import { ArrowLeft, Check, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/controls";
import { studioEntryPath } from "@/lib/auth-routes";
import styles from "./teams.module.css";

export function Teams() {
  const { orgId } = useAuth();
  const clerk = useClerk();
  const router = useRouter();
  const { isLoaded, setActive, userMemberships, userInvitations } = useOrganizationList({
    userMemberships: { infinite: true },
    userInvitations: { status: "pending", infinite: true },
  });
  const busy = useRef(false);
  const [pending, setPending] = useState<string>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const switching = pending !== undefined;

  async function openWorkspace(organization: string | null) {
    if (!setActive || busy.current) return;
    busy.current = true;
    setPending(organization ?? "personal");
    setError("");
    try {
      if (organization === (orgId ?? null)) {
        router.push(studioEntryPath);
      } else {
        await setActive({ organization, redirectUrl: studioEntryPath });
      }
    } catch {
      setError("Couldn’t switch workspaces. Try again.");
      setPending(undefined);
      busy.current = false;
    }
  }

  async function acceptInvitation(id: string) {
    const invitation = userInvitations.data?.find(item => item.id === id);
    if (!invitation || busy.current) return;
    busy.current = true;
    setPending(id);
    setError("");
    setNotice("");
    try {
      await invitation.accept();
      setNotice(`You joined ${invitation.publicOrganizationData.name}.`);
      await Promise.allSettled([userMemberships.revalidate?.(), userInvitations.revalidate?.()]);
    } catch {
      setError("Couldn’t accept the invitation. Refresh the list and try again.");
    } finally {
      busy.current = false;
      setPending(undefined);
    }
  }

  return (
    <main className={styles.shell}>
      <Link className={styles.back} href={studioEntryPath} prefetch={false}><ArrowLeft aria-hidden /> Studio</Link>
      <div className={styles.heading}>
        <h1>Teams</h1>
        <Button variant="action" type="button" disabled={!isLoaded || switching}
          onClick={() => clerk.openCreateOrganization({ afterCreateOrganizationUrl: studioEntryPath, skipInvitationScreen: true })}>
          <Plus aria-hidden /> Create team
        </Button>
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <section className={styles.section} aria-labelledby="your-workspaces">
        <h2 id="your-workspaces">Your workspaces</h2>
        <ul className={styles.list}>
          <li>
            <Button className={styles.workspace} variant="ghost" shape="field" type="button"
              aria-current={isLoaded && !orgId ? "true" : undefined} disabled={!isLoaded || switching}
              busy={pending === "personal"} onClick={() => void openWorkspace(null)}>
              <span>Personal</span>{isLoaded && !orgId && <Check aria-hidden />}
            </Button>
          </li>
          {userMemberships.data?.map(({ organization }) => (
            <li key={organization.id}>
              <Button className={styles.workspace} variant="ghost" shape="field" type="button"
                aria-current={orgId === organization.id ? "true" : undefined} disabled={switching}
                busy={pending === organization.id} onClick={() => void openWorkspace(organization.id)}>
                <span>{organization.name}</span>{orgId === organization.id && <Check aria-hidden />}
              </Button>
            </li>
          ))}
        </ul>
        {(!isLoaded || userMemberships.isLoading) && <p role="status">Loading workspaces…</p>}
        {userMemberships.isError && <Button variant="ghost" type="button" onClick={() => void userMemberships.revalidate()}>
          Retry loading workspaces
        </Button>}
        {userMemberships.hasNextPage && <Button variant="ghost" type="button" disabled={userMemberships.isFetching}
          onClick={() => void userMemberships.fetchNext()}>More teams</Button>}
      </section>
      <section className={styles.section} aria-labelledby="team-invitations">
        <h2 id="team-invitations">Invitations</h2>
        {(!isLoaded || userInvitations.isLoading) && <p role="status">Loading invitations…</p>}
        {userInvitations.isError && <Button variant="ghost" type="button" onClick={() => void userInvitations.revalidate()}>
          Retry loading invitations
        </Button>}
        {isLoaded && !userInvitations.isLoading && !userInvitations.isError && !userInvitations.data?.length && <p>No pending invitations.</p>}
        {Boolean(userInvitations.data?.length) && <ul className={styles.list}>
          {userInvitations.data?.map(invitation => (
            <li className={styles.invitation} key={invitation.id}>
              <span>{invitation.publicOrganizationData.name}</span>
              <Button variant="secondary" type="button" disabled={switching} busy={pending === invitation.id}
                aria-label={`Accept invitation to ${invitation.publicOrganizationData.name}`}
                onClick={() => void acceptInvitation(invitation.id)}>Accept</Button>
            </li>
          ))}
        </ul>}
        {userInvitations.hasNextPage && <Button variant="ghost" type="button" disabled={userInvitations.isFetching}
          onClick={() => void userInvitations.fetchNext()}>More invitations</Button>}
      </section>
    </main>
  );
}
