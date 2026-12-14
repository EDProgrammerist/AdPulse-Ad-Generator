import { UserButton } from "@clerk/nextjs";
import { clerkClient } from "@clerk/nextjs/server";
import { ArrowRight, Box, CalendarDays, CreditCard, Layers, Link2, LockKeyhole, Mail, Pencil, Settings2, Tag, User, Zap } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Badge, ButtonLink } from "@/components/ui/controls";
import { Barcode, Brand, CornerFrame, Panel } from "@/components/ui/presentation";
import { requireUserId } from "@/lib/auth";
import { pricingPath, profilePath, studioEntryPath } from "@/lib/auth-routes";
import { readAccountDeletion } from "@/lib/data/deletion-state";
import { readMonthlyUsage } from "@/lib/data/studio/usage";
import { readStudioAccess, withClerkTimeout } from "@/lib/entitlements";
import { AccountAction, AccountDeletionAction, BillingAction, RefreshProfile, SignOutAction } from "./profile-actions";
import styles from "./profile.module.css";

export const metadata: Metadata = { title: "My Profile | AdPulse" };

const memberDate = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
const day = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const providerNames: Readonly<Record<string, string>> = { github: "GitHub", linkedin_oidc: "LinkedIn", microsoft: "Microsoft", x: "X" };

function providerName(provider: string) {
  const key = provider.replace(/^oauth_/, "");
  return providerNames[key] ?? key.split(/[_-]/).map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
}

function ProfileAvatar({ name, imageUrl, size }: { name: string; imageUrl?: string; size: "portrait" | "small" }) {
  const initials = name.split(/[\s@]+/).slice(0, 2).map(word => Array.from(word)[0]).join("").toUpperCase();
  return <div className={styles.avatar} data-size={size} aria-hidden>
    {imageUrl ? <Image src={imageUrl} alt="" fill unoptimized sizes={size === "portrait" ? "30vw" : "128px"} /> : initials}
  </div>;
}

export default function ProfilePage() {
  return <Suspense fallback={<p className={styles.loading} role="status">Loading profile…</p>}><ProtectedProfile /></Suspense>;
}

async function ProtectedProfile() {
  const userId = await requireUserId();
  await connection();
  const now = new Date();
  const [identity, access, deletion] = await Promise.allSettled([
    clerkClient().then(clerk => withClerkTimeout(clerk.users.getUser(userId))),
    readStudioAccess({ userId, organizationId: null }),
    readAccountDeletion(userId),
  ]);
  const user = identity.status === "fulfilled" ? identity.value : null;
  const personalAccess = access.status === "fulfilled" ? access.value : null;
  const usage = personalAccess ? await readMonthlyUsage(personalAccess, now).catch((error: unknown) => {
    console.error("Profile usage lookup failed", { errorType: error instanceof Error ? error.name : "unknown" });
    return null;
  }) : null;
  const email = user?.primaryEmailAddress?.emailAddress;
  const name = user?.fullName?.trim() || user?.username || email || "Your account";
  const imageUrl = user?.hasImage && user.imageUrl.startsWith("https://") ? user.imageUrl : undefined;
  const nextPayment = personalAccess?.nextPaymentDate;
  const deleting = deletion.status === "fulfilled" && Boolean(deletion.value);

  return <div className={styles.page}>
    <header className={styles.header}>
      <Link href={studioEntryPath}><Brand name="AdPulse" /></Link>
      <nav className={styles.headerNav} aria-label="Main navigation">
        <Link href={studioEntryPath}><Box aria-hidden /> Studio</Link>
        <Link href={pricingPath}><Tag aria-hidden /> Pricing</Link>
      </nav>
      <div className={styles.headerAccount}>
        {usage && <Badge tone="mint"><Zap aria-hidden /> {usage.remaining} {usage.remaining === 1 ? "generation" : "generations"} left</Badge>}
        <UserButton />
      </div>
    </header>

    <main className={styles.layout}>
      <aside className={styles.rail}>
        <div className={styles.portrait}>
          <CornerFrame />
          <ProfileAvatar name={name} imageUrl={imageUrl} size="portrait" />
        </div>
        <nav className={styles.sidebar} aria-label="Profile navigation">
          <ButtonLink variant="action" href={profilePath} aria-current="page"><User aria-hidden /> Profile</ButtonLink>
          <BillingAction><CreditCard aria-hidden /> Plan &amp; Billing</BillingAction>
          <AccountAction><Settings2 aria-hidden /> Account Settings</AccountAction>
          <SignOutAction />
          <Barcode />
        </nav>
      </aside>

      <div className={styles.content}>
        <CornerFrame />
        <div className={styles.intro}>
          <h1>My Profile</h1>
          <p>Manage your account and subscription</p>
          <div className={styles.identity}>
            <ProfileAvatar name={name} imageUrl={imageUrl} size="small" />
            {user ? <div className={styles.identityDetails}>
              <h2>{name}</h2>
              {email && email !== name && <p>{email}</p>}
              <p className={styles.member}><CalendarDays aria-hidden /> Member since {memberDate.format(user.createdAt)}</p>
            </div> : <div className={styles.identityDetails}><p role="status">Account details are unavailable.</p><RefreshProfile /></div>}
            <AccountAction><Pencil aria-hidden /> Edit Profile</AccountAction>
          </div>
        </div>

        <Panel className={styles.plan} title={<span className="sr-only">Current plan</span>}>
          <div><strong className={styles.planBadge}><Badge tone="mint"><Zap aria-hidden /> {personalAccess?.plan ?? "Unavailable"}</Badge></strong><p>Your current plan</p></div>
          <div className={styles.billing}><CalendarDays aria-hidden /><div>
            <p>{nextPayment ? "Next billing date" : "Billing"}</p>
            <strong>{nextPayment ? day.format(nextPayment) : personalAccess ? "No scheduled payment" : "Unavailable"}</strong>
          </div></div>
          <BillingAction primary>Manage Plan <ArrowRight aria-hidden /></BillingAction>
        </Panel>

        <Panel className={styles.usage} title="Usage" caption="Your monthly generation usage">
          {usage ? <>
            <div className={styles.usageMetric}><Layers aria-hidden /><div><strong>{usage.used}</strong><span>Generations used</span></div></div>
            <div className={styles.usageMetric}><Zap aria-hidden /><div><strong>{usage.remaining}</strong><span>Generations remaining</span></div></div>
            <p className={styles.reset}>Resets <time dateTime={usage.resetsAt.toISOString()}>{day.format(usage.resetsAt)} at 00:00 UTC</time></p>
          </> : <div className={styles.usageUnavailable}><p role="status">Usage is unavailable.</p><RefreshProfile /></div>}
        </Panel>

        <section className={styles.account} aria-labelledby="profile-account">
          <h2 id="profile-account">Account</h2>
          <dl>
            <div><dt><Mail aria-hidden /> Email</dt><dd>{user ? email ?? "No email address" : "Unavailable"}</dd></div>
            <div><dt><LockKeyhole aria-hidden /> Password</dt><dd><span>{user ? user.passwordEnabled ? "Password set" : "No password set" : "Unavailable"}</span>
              {user && <AccountAction>{user.passwordEnabled ? "Change" : "Manage"}</AccountAction>}</dd></div>
            <div><dt><Link2 aria-hidden /> Connected accounts</dt><dd>
              {user?.externalAccounts.length ? user.externalAccounts.map(account => <Badge key={account.id} tone="outline">{providerName(account.provider)}</Badge>)
                : user ? "No connected accounts" : "Unavailable"}
            </dd></div>
          </dl>
        </section>

        <section className={styles.danger} aria-labelledby="profile-delete">
          <div><h2 id="profile-delete">Delete account</h2><p>Remove your Personal chats, images, and account. Your team chats stay with your teams.</p></div>
          {deletion.status === "fulfilled" ? <AccountDeletionAction pendingDeletion={deleting} userId={userId} /> : <RefreshProfile />}
        </section>
      </div>
    </main>
  </div>;
}
