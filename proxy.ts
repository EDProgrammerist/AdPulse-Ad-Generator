import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { pricingPath, signInPath, signUpPath, studioEntryPath } from "./lib/auth-routes";

export default clerkMiddleware(async (auth, request) => {
  const { pathname } = request.nextUrl;
  const pageRequest = ["GET", "HEAD"].includes(request.method) && !/^\/(?:api|trpc)(?:\/|$)/.test(pathname);

  if (!pageRequest || pathname === pricingPath) return;
  if ([signInPath, signUpPath].some(path => pathname.startsWith(`${path}/`))) return;

  const { userId, redirectToSignIn } = await auth({ treatPendingAsSignedOut: true });
  if (pathname === signInPath || pathname === signUpPath) {
    if (userId) return NextResponse.redirect(new URL(studioEntryPath, request.url));
    return;
  }

  if (!userId) {
    return redirectToSignIn({ returnBackUrl: request.url });
  }
}, { signInUrl: signInPath, signUpUrl: signUpPath });

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
