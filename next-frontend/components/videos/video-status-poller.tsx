"use client";

import { useEffect, useState } from "react";

import type { Video, VideoStatus } from "@/lib/api/contracts";
import { VideoPlayer } from "@/components/videos/video-player";

const POLL_INTERVAL_MS = 2000;
const TERMINAL_STATUSES: VideoStatus[] = ["ready", "failed"];

const STATUS_LABEL: Record<VideoStatus, string> = {
  draft: "Aguardando upload ser concluído…",
  processing: "Processando vídeo (extraindo metadados e thumbnail)…",
  ready: "Pronto",
  failed: "Falha no processamento",
};

interface VideoStatusPollerProps {
  videoId: string;
  initialVideo: Video;
}

/**
 * Client-side interval polling (phase-03-videos-frontend/TD-03) against the
 * BFF status proxy. Stops once the status reaches a terminal value.
 */
export function VideoStatusPoller({
  videoId,
  initialVideo,
}: VideoStatusPollerProps) {
  const [video, setVideo] = useState<Video>(initialVideo);

  useEffect(() => {
    if (TERMINAL_STATUSES.includes(video.status)) return;

    const interval = setInterval(() => {
      fetch(`/api/videos/${videoId}`)
        .then((res) => (res.ok ? (res.json() as Promise<Video>) : null))
        .then((next) => {
          if (next) setVideo(next);
        })
        .catch(() => {
          // Transient network error — next tick retries.
        });
    }, POLL_INTERVAL_MS);

    return () => clearInterval(interval);
  }, [videoId, video.status]);

  if (video.status === "ready") {
    return <VideoPlayer videoId={videoId} />;
  }

  return (
    <p
      role="status"
      aria-live="polite"
      className="text-body-md text-muted-foreground"
    >
      {STATUS_LABEL[video.status]}
    </p>
  );
}
