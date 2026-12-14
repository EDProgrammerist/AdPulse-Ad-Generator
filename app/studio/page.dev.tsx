import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireStudioScope } from "@/lib/auth";
import { readStudioChats } from "@/lib/data/studio/history";
import { readStudioUsage } from "@/lib/data/studio/usage";
import { readStudioAccess } from "@/lib/entitlements";
import { studioContextKey } from "@/lib/studio/scope";
import { Studio } from "./_studio/studio";

export const metadata: Metadata = { title: "Studio | AdPulse" };

export default function StudioPage() {
  return <Suspense fallback={<p role="status">Loading Studio…</p>}><ProtectedStudio /></Suspense>;
}

async function ProtectedStudio() {
  const scope = await requireStudioScope();
  if (process.env.NODE_ENV !== "development") notFound();

  const access = await readStudioAccess(scope);
  const [chats, usage] = access ? await Promise.all([readStudioChats(access.scope), readStudioUsage(access)]) : [[], null] as const;
  const context = studioContextKey(scope);
  return <Studio key={JSON.stringify([context, usage?.plan, usage?.fullChatHistory, usage?.hdDownloads])}
    chats={chats} usage={usage} context={context} inTeam={scope.organizationId !== null} />;
}
