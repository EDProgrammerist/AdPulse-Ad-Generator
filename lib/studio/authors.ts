import "server-only";

import { createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { clerkClient } from "@clerk/nextjs/server";

export async function readAuthorNames(userIds: readonly string[]) {
  const names = new Map<string, string>();
  if (!userIds.length) return names;

  try {
    const clerk = await clerkClient();
    for (let offset = 0; offset < userIds.length; offset += 100) {
      const batch = userIds.slice(offset, offset + 100);
      const timeout = new AbortController();
      try {
        const { data } = await Promise.race([
          clerk.users.getUserList({ userId: batch, limit: batch.length }),
          delay(4_000, undefined, { signal: timeout.signal }).then(() => { throw new Error("Clerk author lookup timed out."); }),
        ]);
        for (const user of data) {
          const name = user.fullName?.trim() || user.username?.trim();
          if (name) names.set(user.id, name);
        }
      } finally {
        timeout.abort();
      }
    }
  } catch (error) {
    console.error("Studio author lookup failed", { errorType: error instanceof Error ? error.name : "unknown" });
  }
  return names;
}

export function unnamedTeammate(organizationId: string, userId: string) {
  const suffix = createHash("sha256").update(JSON.stringify([organizationId, userId])).digest("hex").slice(0, 8);
  return `Teammate ${suffix}`;
}
