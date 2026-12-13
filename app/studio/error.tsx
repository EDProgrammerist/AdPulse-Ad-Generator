"use client";

import { Button } from "@/components/ui/controls";
import { Panel } from "@/components/ui/presentation";

export default function StudioError({ retry }: { retry: () => void }) {
  return (
    <Panel title="Studio unavailable">
      <p role="alert">Couldn’t load your chats.</p>
      <Button variant="primary" onClick={() => retry()}>Try again</Button>
    </Panel>
  );
}
