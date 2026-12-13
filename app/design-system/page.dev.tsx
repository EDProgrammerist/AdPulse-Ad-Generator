import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireUserId } from "@/lib/auth";
import { DesignSystem } from "./_gallery/design-system";

export default function DesignSystemPage() {
  return <Suspense><ProtectedDesignSystem /></Suspense>;
}

async function ProtectedDesignSystem() {
  await requireUserId();
  if (process.env.NODE_ENV !== "development") {
    notFound();
  }

  return <DesignSystem />;
}
