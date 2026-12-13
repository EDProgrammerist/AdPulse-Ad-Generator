import "server-only";

import { auth } from "@clerk/nextjs/server";

export async function requireUserId() {
  const { userId, redirectToSignIn } = await auth({ treatPendingAsSignedOut: true });

  if (!userId) {
    return redirectToSignIn();
  }

  return userId;
}
