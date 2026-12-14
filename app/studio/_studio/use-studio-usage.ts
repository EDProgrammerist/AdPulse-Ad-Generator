import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { studioUsage, type StudioUsage } from "@/lib/studio/usage";
import type { StudioFetch } from "./requests";

export function useStudioUsage(initialUsage: StudioUsage | null, studioFetch: StudioFetch) {
  const router = useRouter();
  const [usage, setUsage] = useState(initialUsage);
  const active = useRef<AbortController>(null);

  const refreshUsage = useCallback(() => {
    active.current?.abort();
    const request = new AbortController();
    active.current = request;
    void studioFetch("/api/studio/usage", { cache: "no-store", signal: AbortSignal.any([request.signal, AbortSignal.timeout(15_000)]) })
      .then(async response => {
        if (!response.ok) throw new Error("Couldn’t check your plan.");
        const latest = studioUsage.parse(await response.json());
        if (request.signal.aborted) return;
        setUsage(latest);
        if (!initialUsage || latest.plan !== initialUsage.plan || latest.fullChatHistory !== initialUsage.fullChatHistory
          || latest.hdDownloads !== initialUsage.hdDownloads) router.refresh();
      }).catch(() => {
        if (!request.signal.aborted) setUsage(null);
      });
  }, [initialUsage, router, studioFetch]);

  useEffect(() => {
    function refreshVisible() {
      if (document.visibilityState === "visible") refreshUsage();
    }
    const timer = window.setInterval(refreshVisible, 30_000);
    document.addEventListener("visibilitychange", refreshVisible);
    if (!initialUsage) refreshVisible();
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshVisible);
      active.current?.abort();
    };
  }, [initialUsage, refreshUsage]);

  return { usage, refreshUsage };
}
