import Link from "next/link";

import type { VideoSuggestion } from "@/lib/api/contracts";

interface VideoSuggestionsProps {
  suggestions: VideoSuggestion[];
}

function formatDuration(seconds: number | null): string | null {
  if (seconds === null) return null;
  const minutes = Math.floor(seconds / 60);
  const remaining = Math.floor(seconds % 60);
  return `${minutes}:${remaining.toString().padStart(2, "0")}`;
}

/**
 * Sidebar suggestions (phase-05-video-viewing/TD-02) — pure presentational,
 * server-rendered alongside the main video page (no client interactivity).
 */
export function VideoSuggestions({ suggestions }: VideoSuggestionsProps) {
  if (suggestions.length === 0) {
    return (
      <p className="text-body-sm text-muted-foreground">
        Nenhuma sugestão disponível no momento.
      </p>
    );
  }

  return (
    <ul className="flex flex-col gap-3">
      {suggestions.map((video) => (
        <li key={video.id}>
          <Link
            href={`/videos/${video.id}`}
            className="flex flex-col gap-1 rounded-[var(--radius-2)] p-2 transition-colors hover:bg-muted"
          >
            <span className="line-clamp-2 text-body-sm font-medium text-foreground">
              {video.title ?? "Sem título"}
            </span>
            <span className="text-body-sm text-muted-foreground">
              {video.viewsCount} visualizações
              {formatDuration(video.durationSeconds) &&
                ` • ${formatDuration(video.durationSeconds)}`}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
