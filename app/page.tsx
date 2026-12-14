import { UserButton } from "@clerk/nextjs";
import { User } from "lucide-react";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { requireUserId } from "@/lib/auth";
import { profilePath, studioEntryPath } from "@/lib/auth-routes";
import { AuthHeader } from "./_auth/auth-header";
import styles from "./_auth/auth.module.css";

export default function HomePage() {
  return <Suspense><ProtectedHome /></Suspense>;
}

async function ProtectedHome() {
  await requireUserId();
  if (studioEntryPath !== "/") redirect(studioEntryPath);

  return (
    <div className={styles.page}>
      <AuthHeader />
      <main className={styles.content}>
        <h1 className={styles.title}>Your AdPulse account</h1>
        <UserButton showName>
          <UserButton.MenuItems><UserButton.Link label="My Profile" labelIcon={<User aria-hidden />} href={profilePath} /></UserButton.MenuItems>
        </UserButton>
      </main>
    </div>
  );
}
