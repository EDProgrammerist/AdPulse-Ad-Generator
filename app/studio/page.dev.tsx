import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireStudioScope } from "@/lib/auth";
import { readStudioChats } from "@/lib/data/studio/history";
import { studioContextKey } from "@/lib/studio/scope";
import { Studio } from "./_studio/studio";

export const metadata: Metadata = { title: "Studio | AdPulse" };

export default function StudioPage() {
  return <Suspense fallback={<p role="status">Loading Studio…</p>}><ProtectedStudio /></Suspense>;
}

async function ProtectedStudio() {
  const scope = await requireStudioScope();
  if (process.env.NODE_ENV !== "development") notFound();

  const chats = await readStudioChats(scope);
  const context = studioContextKey(scope);
  return <Studio key={context} chats={chats} context={context} inTeam={scope.organizationId !== null} />;
}
