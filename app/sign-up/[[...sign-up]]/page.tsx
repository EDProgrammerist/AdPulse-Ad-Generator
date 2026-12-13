import { SignUp } from "@clerk/nextjs";
import type { Metadata } from "next";
import { authAppearance } from "../../_auth/appearance";
import { AuthLoading, AuthScreen } from "../../_auth/auth-screen";
import headphones from "../../_auth/headphones.webp";

export const metadata: Metadata = { title: "Sign up | AdPulse" };

export default function SignUpPage() {
  return (
    <AuthScreen title="Sign up" artwork={headphones}
      artworkDescription="Mint and cream headphones surrounded by white lilies. Turn products into stunning ads.">
      <SignUp appearance={authAppearance} fallback={<AuthLoading />} />
    </AuthScreen>
  );
}
