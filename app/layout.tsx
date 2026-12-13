import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata } from "next";
import { Chakra_Petch, Geist, Geist_Mono, Inter, Space_Grotesk } from "next/font/google";
import { signInPath, signUpPath, studioEntryPath } from "@/lib/auth-routes";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const angular = Chakra_Petch({ subsets: ["latin"], weight: "700", variable: "--font-chakra", preload: false });
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", preload: false });
const space = Space_Grotesk({ subsets: ["latin"], variable: "--font-space", preload: false });

export const metadata: Metadata = {
  title: "AdPulse",
  description: "Create, edit, and generate product ads with AI.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${angular.variable} ${inter.variable} ${space.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <ClerkProvider
          signInUrl={signInPath}
          signUpUrl={signUpPath}
          signInFallbackRedirectUrl={studioEntryPath}
          signUpFallbackRedirectUrl={studioEntryPath}
          afterSignOutUrl={signInPath}
          appearance={{
            cssLayerName: "clerk",
            variables: {
              colorPrimary: "var(--color-ink)",
              colorPrimaryForeground: "var(--color-white)",
              colorForeground: "var(--color-ink)",
              colorNeutral: "var(--color-ink)",
              colorBackground: "var(--color-cream)",
              colorInput: "var(--color-paper)",
              colorInputForeground: "var(--color-ink)",
              colorDanger: "var(--color-error)",
              colorRing: "var(--color-teal)",
              fontFamily: "var(--font-ui)",
              borderRadius: "var(--radius-field)",
            },
          }}
          localization={{
            socialButtonsBlockButton: "Continue with {{provider|titleize}}",
            socialButtonsBlockButtonManyInView: "Continue with {{provider|titleize}}",
            dividerText: "OR",
            signIn: { start: {
              title: "Continue with AdPulse",
              titleCombined: "Continue with AdPulse",
              subtitle: "Sign in to create, edit, and generate product ads with AI.",
              subtitleCombined: "Sign in to create, edit, and generate product ads with AI.",
              actionText: "New to AdPulse?",
            } },
            signUp: { start: {
              title: "Create your AdPulse account",
              subtitle: "Start creating polished product ads in minutes.",
            } },
          }}
        >
          {children}
        </ClerkProvider>
      </body>
    </html>
  );
}
