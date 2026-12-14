import "server-only";

import { clerkClient } from "@clerk/nextjs/server";
import { isClerkAPIResponseError } from "@clerk/nextjs/errors";
import { z } from "zod";
import { planFeatures, plans, standardChatHistoryLimit } from "@/lib/plans";
import type { StudioScope } from "@/lib/studio/scope";
import type { StudioUsage } from "@/lib/studio/usage";

const subscription = z.object({
  payerId: z.string(),
  subscriptionItems: z.array(z.object({
    payerId: z.string().optional(),
    status: z.enum(["active", "canceled", "ended", "expired", "incomplete", "past_due", "abandoned", "upcoming"]),
    periodStart: z.number(),
    periodEnd: z.number().nullable(),
    plan: z.object({
      slug: z.string(),
      forPayerType: z.enum(["user", "org"]),
      features: z.array(z.object({ slug: z.string() })),
    }).nullable(),
  })),
});
const nextPayment = z.object({ date: z.int().positive().max(8_640_000_000_000_000) });

export type StudioAccess = Omit<StudioUsage, "remaining"> & {
  scope: StudioScope;
  monthlyGenerations: number;
  nextPaymentDate: number | null;
};

export async function withClerkTimeout<T>(request: Promise<T>): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([request, new Promise<never>((_, reject) => {
      timeout = setTimeout(() => reject(new Error("Clerk request timed out.")), 5_000);
    })]);
  } finally {
    clearTimeout(timeout);
  }
}

export async function readStudioAccess(scope: StudioScope): Promise<StudioAccess | null> {
  const { organizationId, userId } = scope;
  try {
    const clerk = await clerkClient();
    const data = await withClerkTimeout(organizationId
      ? clerk.billing.getOrganizationBillingSubscription(organizationId)
      : clerk.billing.getUserBillingSubscription(userId)).catch((error: unknown) => {
      if (isClerkAPIResponseError(error) && error.status === 404) return null;
      throw error;
    });
    const status = data ? subscription.parse(data) : null;
    if (status?.subscriptionItems.some(item => item.payerId !== undefined && item.payerId !== status.payerId)) {
      throw new Error("Clerk returned a subscription item for a different billing payer.");
    }

    const paidId = organizationId ? "team" : "pro";
    const payerType = organizationId ? "org" : "user";
    const now = Date.now();
    const active = status?.subscriptionItems.find(({ plan, status, periodStart, periodEnd }) =>
      plan?.slug === paidId && plan.forPayerType === payerType && periodStart <= now &&
      ((status === "active" && (periodEnd === null || now < periodEnd)) ||
        (status === "canceled" && periodEnd !== null && now < periodEnd)));
    const plan = active ? plans[paidId] : plans.free;
    const features = new Set(active?.plan?.features.map(feature => feature.slug));
    let generationBlocked = organizationId && !active ? "Ask a team admin to upgrade to generate ads." : null;
    if (organizationId && active) {
      const organization = await withClerkTimeout(clerk.organizations.getOrganization({ organizationId, includeMembersCount: true }));
      const members = z.int().nonnegative().parse(organization.membersCount);
      if (members > plans.team.maxPeople) generationBlocked = `Team supports up to ${plans.team.maxPeople} people. Reduce the team size to generate ads.`;
    }

    const fullChatHistory = features.has(planFeatures.fullChatHistory);
    return {
      plan: organizationId && !active ? "Team unpaid" : plan.name,
      scope: { ...scope, historyLimit: fullChatHistory ? undefined : standardChatHistoryLimit },
      monthlyGenerations: generationBlocked ? 0 : plan.monthlyGenerations,
      nextPaymentDate: active?.status === "active" ? nextPayment.safeParse(data?.nextPayment).data?.date ?? null : null,
      variationsPerRequest: features.has(planFeatures.fourVariations) ? plan.variationsPerRequest : plans.free.variationsPerRequest,
      hdDownloads: features.has(planFeatures.hdDownloads),
      fullChatHistory,
      generationBlocked,
    };
  } catch (error) {
    console.error("Studio billing lookup failed", { payerType: organizationId ? "org" : "user",
      errorType: error instanceof Error ? error.name : "unknown", status: isClerkAPIResponseError(error) ? error.status : undefined });
    return null;
  }
}
