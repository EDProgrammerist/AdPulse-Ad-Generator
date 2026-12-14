"use client";

import { useAuth } from "@clerk/nextjs";
import { CheckoutButton } from "@clerk/nextjs/experimental";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/controls";
import { studioEntryPath } from "@/lib/auth-routes";

export function PlanCheckoutButton({ planId, organizationId }: { planId: string; organizationId: string | null }) {
  const { isLoaded, userId, orgId, orgRole } = useAuth();
  const ready = isLoaded && userId && (orgId ?? null) === organizationId && (!organizationId || orgRole === "org:admin");
  const button = <Button variant={organizationId ? "secondary" : "action"} disabled={!ready}>
    {organizationId ? "Choose Team" : <>Upgrade to Pro<ArrowRight aria-hidden /></>}
  </Button>;
  if (!ready) return button;
  return <CheckoutButton planId={planId} planPeriod="month" for={organizationId ? "organization" : "user"}
    newSubscriptionRedirectUrl={studioEntryPath}>{button}</CheckoutButton>;
}
