import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireUserId } from "@/lib/auth";
import { readStudioChats } from "@/lib/data/studio/history";
import { Studio } from "./_studio/studio";

export const metadata: Metadata = { title: "Studio | AdPulse" };

export default function StudioPage() {
  return <Suspense fallback={<p role="status">Loading Studio…</p>}><ProtectedStudio /></Suspense>;
}

async function ProtectedStudio() {
  const userId = await requireUserId();
  if (process.env.NODE_ENV !== "development") notFound();

  const chats = await readStudioChats(userId);
  return <Studio key={userId} chats={chats} />;
}
