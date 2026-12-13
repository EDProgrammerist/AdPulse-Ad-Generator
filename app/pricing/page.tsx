import type { Metadata } from "next";
import Link from "next/link";
import { Panel } from "@/components/ui/presentation";
import { signUpPath } from "@/lib/auth-routes";
import { AuthHeader } from "../_auth/auth-header";
import styles from "../_auth/auth.module.css";

export const metadata: Metadata = { title: "Pricing | AdPulse" };

export default function PricingPage() {
  return (
    <div className={styles.page}>
      <AuthHeader />
      <main className={styles.content}>
        <h1 className={styles.title}>Pricing</h1>
        <div className={styles.plans}>
          <Panel title="Free">
            <ul>
              <li>10 generations per month</li>
              <li>2 variations per request</li>
            </ul>
          </Panel>
          <Panel title="Pro">
            <ul>
              <li>200 generations per month</li>
              <li>4 variations per request</li>
              <li>HD downloads and full history</li>
            </ul>
          </Panel>
        </div>
        <Link href={signUpPath} className={styles.pricingLink}>Create account</Link>
      </main>
    </div>
  );
}
