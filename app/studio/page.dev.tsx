import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireUserId } from "@/lib/auth";
import { Studio } from "./_studio/studio";

export const metadata: Metadata = { title: "Studio | AdPulse" };

export default function StudioPage() {
  return <Suspense><ProtectedStudio /></Suspense>;
}

async function ProtectedStudio() {
  await requireUserId();
  if (process.env.NODE_ENV !== "development") notFound();

  return <Studio />;
}
