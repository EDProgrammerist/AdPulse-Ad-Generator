import { useEffect, useRef, useState } from "react";
import type { z } from "zod";
import type { Ratio } from "@/lib/data/studio/types";
import type { FillRequest, previewDetails } from "@/lib/studio/preview";
import { readPreview, readPreviewImage, requestFill, updateHeadline, type StudioFetch } from "./requests";

type PreviewImage = { key: string; url: string };
type PreviewDetails = z.infer<typeof previewDetails>;

export function usePreview(assetId: string | undefined, ratio: Ratio, studioFetch: StudioFetch, refreshUsage: () => void) {
  const [details, setDetails] = useState<PreviewDetails>();
  const [detailsError, setDetailsError] = useState("");
  const [fillError, setFillError] = useState("");
  const [renderError, setRenderError] = useState<{ key: string; message: string }>();
  const [image, setImage] = useState<PreviewImage>();
  const [detailsRevision, setDetailsRevision] = useState(0);
  const [imageRevision, setImageRevision] = useState(0);
  const [startingFill, setStartingFill] = useState(false);
  const mutations = useRef<AbortController>(null);
  const fillSubmission = useRef<FillRequest>(null);
  const displayedUrl = useRef<string>(null);

  useEffect(() => {
    const controller = new AbortController();
    mutations.current = controller;
    return () => {
      controller.abort();
      if (displayedUrl.current) URL.revokeObjectURL(displayedUrl.current);
      displayedUrl.current = null;
    };
  }, []);

  useEffect(() => {
    if (!assetId) return;
    const controller = new AbortController();
    void readPreview(studioFetch, assetId, controller.signal).then(result => {
      if (!controller.signal.aborted) setDetails(result);
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setDetailsError(error instanceof Error ? error.message : "Couldn’t load the preview.");
    });
    return () => controller.abort();
  }, [assetId, detailsRevision, studioFetch]);

  const pending = details?.fill.status === "queued" || details?.fill.status === "running";
  useEffect(() => {
    if (!assetId || !pending) return;
    const controller = new AbortController();
    let timer: number;
    async function poll(id: string) {
      try {
        const result = await readPreview(studioFetch, id, controller.signal);
        if (controller.signal.aborted) return;
        setDetails(current => current && { ...current, fill: result.fill });
        setFillError("");
        if (result.fill.status !== "queued" && result.fill.status !== "running") {
          if (result.fill.status === "failed") refreshUsage();
          return;
        }
      } catch {
        if (controller.signal.aborted) return;
        setFillError("Couldn’t check the landscape image. Reconnecting…");
      }
      timer = window.setTimeout(() => { void poll(id); }, 2_000);
    }
    timer = window.setTimeout(() => { void poll(assetId); }, 2_000);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [assetId, pending, refreshUsage, studioFetch]);

  const canRender = Boolean(details && (ratio !== "16:9" || details.fill.status === "available"));
  const imageKey = canRender ? JSON.stringify([assetId, ratio, details?.headline, imageRevision]) : "";
  useEffect(() => {
    if (!assetId || !imageKey) return;
    const controller = new AbortController();
    let url: string | undefined;
    void readPreviewImage(studioFetch, assetId, ratio, controller.signal).then(async ({ blob }) => {
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(blob);
      const preview = new Image();
      preview.src = url;
      await preview.decode();
      if (controller.signal.aborted) return;
      if (displayedUrl.current) URL.revokeObjectURL(displayedUrl.current);
      displayedUrl.current = url;
      setImage({ key: imageKey, url });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setRenderError({ key: imageKey,
        message: error instanceof Error ? error.message : "Couldn’t render this preview." });
    });
    return () => {
      controller.abort();
      if (url && url !== displayedUrl.current) URL.revokeObjectURL(url);
    };
  }, [assetId, imageKey, ratio, studioFetch]);

  async function save(headline: string) {
    const signal = mutations.current?.signal;
    if (!assetId || !signal) return;
    const result = await updateHeadline(studioFetch, assetId, headline, signal);
    if (!signal.aborted) setDetails(current => current && { ...current, headline: result.headline });
  }

  async function startLandscape() {
    const signal = mutations.current?.signal;
    if (!assetId || !signal || !details || startingFill || pending || details.fill.status === "available") return;
    const retryId = details.fill.status === "failed" ? details.fill.attemptId : undefined;
    if (!fillSubmission.current || fillSubmission.current.retryId !== retryId) fillSubmission.current = { requestId: crypto.randomUUID(), retryId };
    setStartingFill(true);
    setFillError("");
    try {
      const fill = await requestFill(studioFetch, assetId, fillSubmission.current, signal);
      if (!signal.aborted) {
        setDetails(current => current && { ...current, fill });
        fillSubmission.current = null;
        refreshUsage();
      }
    } catch (error) {
      if (!signal.aborted) setFillError(error instanceof Error ? error.message : "Couldn’t request the landscape image.");
    } finally {
      if (!signal.aborted) setStartingFill(false);
    }
  }

  return {
    details, detailsError, fillError, startingFill, pending, save, startLandscape,
    async download() {
      const signal = mutations.current?.signal;
      if (!assetId || !signal) return;
      const { blob, filename } = await readPreviewImage(studioFetch, assetId, ratio, signal);
      if (signal.aborted) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
    },
    renderError: renderError?.key === imageKey ? renderError.message : "",
    image: image?.key === imageKey ? image : undefined,
    reloadDetails() {
      setDetailsError("");
      setDetailsRevision(revision => revision + 1);
    },
    reloadImage() { setImageRevision(revision => revision + 1); },
  };
}
