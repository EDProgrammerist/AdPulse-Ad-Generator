import { Check } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { Badge, ButtonLink } from "@/components/ui/controls";
import { CornerFrame, Divider, Media, Panel } from "@/components/ui/presentation";
import { signUpPath } from "@/lib/auth-routes";
import lumiere from "@/lib/data/studio/artwork/lumiere.webp";
import { planCurrency, plans, type PlanId } from "@/lib/plans";
import { AuthHeader } from "../_auth/auth-header";
import authStyles from "../_auth/auth.module.css";
import { CheckoutAction, CheckoutStatus } from "./checkout-action";
import styles from "./pricing.module.css";

export const metadata: Metadata = { title: "Pricing | AdPulse" };

const monthlyPrice = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: planCurrency,
  trailingZeroDisplay: "stripIfInteger",
});

const planIds: readonly PlanId[] = ["free", "pro", "team"];

const planDescriptions = {
  free: "Create your first product ads with AI.",
  pro: "Get more room to create and refine your ads.",
  team: "Everything in Pro for your team.",
} satisfies Record<PlanId, string>;

function PlanCard({ id }: { id: PlanId }) {
  const plan = plans[id];
  const featured = id === "pro";
  const maxPeople = "maxPeople" in plan ? plan.maxPeople : undefined;
  const features = [
    `${plan.monthlyGenerations} ${maxPeople ? "shared " : ""}generations per month`,
    maxPeople && `Up to ${maxPeople} people`,
    `${plan.variationsPerRequest} variations per request`,
    plan.hdDownloads && "HD downloads",
    plan.fullChatHistory && "Full chat history",
  ];

  return (
    <Panel className={styles.card} title={<Badge tone={featured ? "mint" : "neutral"}>{plan.name}</Badge>}>
      <div className={styles.cardContent} data-featured={featured}>
        <p className={styles.price}><strong>{monthlyPrice.format(plan.monthlyPriceCents / 100)}</strong>{" "}<span>/ month</span></p>
        <p className={styles.description}>{planDescriptions[id]}</p>
        <Divider />
        <ul className={styles.features} role="list">
          {features.filter(feature => typeof feature === "string").map(feature => (
            <li key={feature}><Check aria-hidden />{feature}</li>
          ))}
        </ul>
        <div className={styles.action}>
          {id === "free" ? (
            <ButtonLink href={signUpPath} variant="secondary">Get started</ButtonLink>
          ) : (
            <Suspense fallback={<CheckoutStatus id={id} text="Checking your plan…" />}>
              <CheckoutAction id={id} />
            </Suspense>
          )}
        </div>
      </div>
    </Panel>
  );
}

export default function PricingPage() {
  return (
    <div className={authStyles.page}>
      <AuthHeader currentPage="pricing" />
      <main className={styles.layout}>
        <CornerFrame />
        <div className={styles.intro}>
          <div>
            <h1>Choose<br />your plan</h1>
            <p>Generate, edit, and create product ads with AI.</p>
          </div>
          <div className={styles.artwork}>
            <Media src={lumiere} alt="" kind="frame" />
            <CornerFrame />
          </div>
        </div>
        <div className={styles.plans}>
          {planIds.map(id => <PlanCard key={id} id={id} />)}
        </div>
      </main>
    </div>
  );
}
