import { clerkMiddleware } from "@clerk/nextjs/server";
import { pricingPath, signInPath, signUpPath } from "./lib/auth-routes";

export default clerkMiddleware(async (auth, request) => {
  const { pathname } = request.nextUrl;
  const publicPage = pathname === pricingPath || [signInPath, signUpPath].some(path =>
    pathname === path || pathname.startsWith(`${path}/`),
  );
  const pageRequest = ["GET", "HEAD"].includes(request.method) && !/^\/(?:api|trpc)(?:\/|$)/.test(pathname);

  if (publicPage || !pageRequest) return;

  const { userId, redirectToSignIn } = await auth({ treatPendingAsSignedOut: true });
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
