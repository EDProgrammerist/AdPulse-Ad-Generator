import { auth, clerkClient } from "@clerk/nextjs/server";
import { ArrowRight } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/controls";
import { pricingPath, signInPath, studioEntryPath, studioTeamsPath } from "@/lib/auth-routes";
import { readStudioAccess, withClerkTimeout } from "@/lib/entitlements";
import { planCurrency, plans } from "@/lib/plans";
import { PlanCheckoutButton } from "./checkout-button";

type PaidPlan = "pro" | "team";

export function CheckoutStatus({ id, text }: { id: PaidPlan; text: string }) {
  return <>
    <Button variant={id === "pro" ? "action" : "secondary"} aria-describedby={`${id}-availability`} disabled>
      {id === "pro" ? "Upgrade to Pro" : "Choose Team"}
      {id === "pro" && <ArrowRight aria-hidden />}
    </Button>
    <p id={`${id}-availability`}>{text}</p>
  </>;
}

async function checkoutPlanId(id: PaidPlan) {
  try {
    const { billing } = await clerkClient();
    const payerType = id === "pro" ? "user" : "org";
    const { data } = await withClerkTimeout(billing.getPlanList({ payerType, limit: 100 }));
    return data.find(plan => plan.slug === id && plan.forPayerType === payerType && plan.publiclyVisible &&
      plan.fee?.amount === plans[id].monthlyPriceCents && plan.fee.currency.toUpperCase() === planCurrency)?.id;
  } catch (error) {
    console.error("Pricing checkout plan lookup failed", { plan: id, errorType: error instanceof Error ? error.name : "unknown" });
    return undefined;
  }
}

export async function CheckoutAction({ id }: { id: PaidPlan }) {
  const { userId, orgId, orgRole } = await auth({ treatPendingAsSignedOut: true });
  const pro = id === "pro";
  const variant = pro ? "action" : "secondary";
  if (!userId) {
    return <ButtonLink variant={variant} href={`${signInPath}?redirect_url=${encodeURIComponent(pricingPath)}`}>
      Sign in to {pro ? "upgrade" : "choose Team"}
    </ButtonLink>;
  }
  if (pro && orgId) return <CheckoutStatus id={id} text="Switch to Personal to upgrade." />;
  if (!pro && !orgId) {
    return <ButtonLink variant={variant} href={process.env.NODE_ENV === "development" ? studioTeamsPath : studioEntryPath}>
      Choose a team
    </ButtonLink>;
  }
  if (!pro && orgRole !== "org:admin") return <CheckoutStatus id={id} text="Ask a team admin to upgrade." />;

  const access = await readStudioAccess({ userId, organizationId: orgId ?? null });
  if (!access) return <CheckoutStatus id={id} text="Couldn’t check your plan. Try again." />;
  if (access.plan === plans[id].name) return <CheckoutStatus id={id} text="Current plan" />;

  const planId = await checkoutPlanId(id);
  if (planId) return <PlanCheckoutButton planId={planId} organizationId={orgId ?? null} />;
  return <CheckoutStatus id={id} text="Checkout is unavailable. Try again." />;
}
