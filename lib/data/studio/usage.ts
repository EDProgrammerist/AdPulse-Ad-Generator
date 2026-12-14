import "server-only";

import type { StudioAccess } from "@/lib/entitlements";
import { studioPayerId } from "@/lib/studio/scope";
import type { StudioUsage } from "@/lib/studio/usage";
import { db } from "@/prisma/db";
import { usageMonth } from "./generations";

export async function readStudioUsage(access: StudioAccess): Promise<StudioUsage> {
  const { plan, scope, monthlyGenerations, variationsPerRequest, generationBlocked, fullChatHistory, hdDownloads } = access;
  const usage = await db.orm.public.MonthlyUsage.where({ payerId: studioPayerId(scope), month: usageMonth(new Date()) }).first();
  return { plan, remaining: Math.max(0, monthlyGenerations - (usage?.used ?? 0)),
    variationsPerRequest, generationBlocked, fullChatHistory, hdDownloads };
}
