import { SignIn } from "@clerk/nextjs";
import type { Metadata } from "next";
import { authAppearance } from "../../_auth/appearance";
import { AuthLoading, AuthScreen } from "../../_auth/auth-screen";
import perfume from "../../_auth/perfume.webp";

export const metadata: Metadata = { title: "Sign in | AdPulse" };

export default function SignInPage() {
  return (
    <AuthScreen title="Sign in" artwork={perfume}
      artworkDescription="Lumière perfume surrounded by white lilies. Turn your products into stunning ads with AI.">
      <SignIn appearance={authAppearance} fallback={<AuthLoading />} />
    </AuthScreen>
  );
}
