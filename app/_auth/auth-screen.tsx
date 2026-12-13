import Image, { type StaticImageData } from "next/image";
import { Suspense, type ReactNode } from "react";
import { Badge } from "@/components/ui/controls";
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
      <main className={styles.layout} data-artwork-first={title === "Sign up"}>
        <section className={styles.formPanel} aria-label={title}>
          <CornerFrame />
          <Badge tone="mint">{title}</Badge>
          <Suspense fallback={<AuthLoading />}>
            {children}
          </Suspense>
        </section>
        <div className={styles.photoPanel}>
          <CornerFrame />
          <Image src={artwork} alt={artworkDescription} className={styles.photo}
            sizes="(max-width: 767px) 100vw, 50vw" preload />
        </div>
      </main>
    </div>
  );
}

export function AuthLoading() {
  return <MediaPlaceholder state="loading">Loading account form…</MediaPlaceholder>;
}
