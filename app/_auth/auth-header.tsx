import { Box, Tag } from "lucide-react";
import Link from "next/link";
import { Brand } from "@/components/ui/presentation";
import { pricingPath, studioEntryPath } from "@/lib/auth-routes";
import styles from "./auth.module.css";

export function AuthHeader({ currentPage }: { currentPage?: "pricing" }) {
  return (
    <header className={styles.header}>
      <Link href={studioEntryPath} prefetch={false} className={styles.brand}>
        <Brand name="AdPulse" />
      </Link>
      <nav className={styles.navigation} aria-label="Main navigation">
        <Link href={studioEntryPath} prefetch={false}><Box aria-hidden /> Studio</Link>
        <Link href={pricingPath} aria-current={currentPage === "pricing" ? "page" : undefined}><Tag aria-hidden /> Pricing</Link>
      </nav>
    </header>
  );
}
