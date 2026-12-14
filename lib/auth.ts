import "server-only";

import { auth } from "@clerk/nextjs/server";
import type { StudioScope } from "./studio/scope";

export async function requireUserId() {
  return (await requireStudioScope()).userId;
}

export async function requireStudioScope(): Promise<StudioScope> {
  const { userId, orgId, redirectToSignIn } = await auth({ treatPendingAsSignedOut: true });

  if (!userId) {
    return redirectToSignIn();
  }

  return { userId, organizationId: orgId ?? null };
}
