import Image, { type StaticImageData } from "next/image";
import { Suspense, type ReactNode } from "react";
import { CornerFrame, MediaPlaceholder } from "@/components/ui/presentation";
import { AuthHeader } from "./auth-header";
import styles from "./auth.module.css";

export function AuthScreen({ title, artwork, artworkDescription, children }: {
  title: "Sign in" | "Sign up";
  artwork: StaticImageData;
  artworkDescription: string;
  children: ReactNode;
}) {
  return (
    <div className={styles.page}>
      <AuthHeader />
      <main className={styles.layout}>
        <section className={styles.formPanel} aria-label={title}>
          <CornerFrame />
          <Suspense fallback={<AuthLoading />}>
            {children}
          </Suspense>
        </section>
        <div className={styles.photoPanel}>
          <CornerFrame />
          <Image src={artwork} alt={artworkDescription} className={styles.photo}
            sizes="(max-width: 440px) calc(100vw - 56px), (max-width: 768px) 384px, (max-width: 1080px) 44vw, 480px" preload />
        </div>
      </main>
    </div>
  );
}

export function AuthLoading() {
  return <MediaPlaceholder state="loading">Loading account form…</MediaPlaceholder>;
}
