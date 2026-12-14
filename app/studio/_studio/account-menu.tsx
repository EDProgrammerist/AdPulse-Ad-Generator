"use client";

import { UserButton, useAuth, useClerk, useOrganization } from "@clerk/nextjs";
import { Settings, User, UserPlus, Users } from "lucide-react";
import { profilePath, studioEntryPath, studioTeamsPath } from "@/lib/auth-routes";
import styles from "./studio.module.css";

export function StudioAccountMenu() {
  const clerk = useClerk();
  const { orgRole } = useAuth();
  const { isLoaded, organization } = useOrganization();
  const context = organization?.name ?? "Personal";

  return (
    <div className={styles.account}>
      {isLoaded && <span className={styles.accountContext} title={context}>{context}</span>}
      <UserButton appearance={{ elements: { userButtonTrigger: styles.accountTrigger } }}>
        <UserButton.MenuItems>
          <UserButton.Link label="My Profile" labelIcon={<User aria-hidden />} href={profilePath} />
          <UserButton.Link label="Teams" labelIcon={<Users aria-hidden />} href={studioTeamsPath} />
          {orgRole === "org:admin" && <UserButton.Action label="Invite teammate" labelIcon={<UserPlus aria-hidden />}
            onClick={() => clerk.openInviteMembers()} />}
          {Boolean(organization) && <UserButton.Action label="Manage team" labelIcon={<Settings aria-hidden />}
            onClick={() => clerk.openOrganizationProfile({ afterLeaveOrganizationUrl: studioEntryPath })} />}
        </UserButton.MenuItems>
      </UserButton>
    </div>
  );
}
