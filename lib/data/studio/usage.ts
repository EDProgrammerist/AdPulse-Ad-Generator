import "server-only";

import type { StudioAccess } from "@/lib/entitlements";
import { studioPayerId } from "@/lib/studio/scope";
import type { StudioUsage } from "@/lib/studio/usage";
import { db } from "@/prisma/db";
import { usageMonth } from "./generations";

export async function readMonthlyUsage(access: StudioAccess, now: Date) {
  const usage = await db.orm.public.MonthlyUsage.where({ payerId: studioPayerId(access.scope), month: usageMonth(now) }).first();
  const used = usage?.used ?? 0;
  const limit = access.monthlyGenerations;
  const resetsAt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return { used, limit, remaining: Math.max(0, limit - used), resetsAt };
}

export async function readStudioUsage(access: StudioAccess): Promise<StudioUsage> {
  const { plan, variationsPerRequest, generationBlocked, fullChatHistory, hdDownloads } = access;
  const { remaining } = await readMonthlyUsage(access, new Date());
  return { plan, remaining,
    variationsPerRequest, generationBlocked, fullChatHistory, hdDownloads };
}
