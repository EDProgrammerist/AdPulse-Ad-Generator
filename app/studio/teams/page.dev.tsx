import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireStudioScope } from "@/lib/auth";
import { Teams } from "./teams";

export const metadata: Metadata = { title: "Teams | AdPulse" };

export default function TeamsPage() {
  return <Suspense fallback={<p role="status">Loading teams…</p>}><ProtectedTeams /></Suspense>;
}

async function ProtectedTeams() {
  await requireStudioScope();
  if (process.env.NODE_ENV !== "development") notFound();
  return <Teams />;
}
