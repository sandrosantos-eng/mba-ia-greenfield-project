import { Button } from "@/components/ui/button";

interface VideoPlayerProps {
  videoId: string;
}

/**
 * Thin wrapper over native `<video>` (phase-03-videos-frontend/TD-05) — both
 * `src`/`href` point at the same-origin BFF proxy routes
 * (`app/api/videos/[id]/{stream,download}`), which re-redirect to the
 * presigned storage URL (TD-04). No new player dependency.
 */
export function VideoPlayer({ videoId }: VideoPlayerProps) {
  return (
    <div className="flex flex-col gap-4">
      <video
        controls
        className="w-full rounded-[var(--radius-2)] bg-black"
        src={`/api/videos/${videoId}/stream`}
      />
      <Button asChild variant="outline">
        <a href={`/api/videos/${videoId}/download`}>Baixar vídeo</a>
      </Button>
    </div>
  );
}
