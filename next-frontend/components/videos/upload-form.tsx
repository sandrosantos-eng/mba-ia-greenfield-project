"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useVideoUpload } from "@/lib/videos/use-video-upload";

export function UploadForm() {
  const router = useRouter();
  const { status, progress, videoId, error, start } = useVideoUpload();
  const [fileName, setFileName] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (status === "success" && videoId) {
      router.push(`/videos/${videoId}`);
    }
  }, [status, videoId, router]);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = inputRef.current?.files?.[0];
    if (file) start(file);
  }

  const isUploading = status === "uploading";

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="video-file">Vídeo</Label>
        <input
          id="video-file"
          ref={inputRef}
          type="file"
          accept="video/*"
          disabled={isUploading}
          onChange={(e) => setFileName(e.target.files?.[0]?.name ?? null)}
          className="text-body-md text-foreground file:mr-4 file:rounded-[var(--radius-3)] file:border-0 file:bg-secondary file:px-4 file:py-2 file:text-label-md"
        />
      </div>

      {isUploading && (
        <div
          role="progressbar"
          aria-valuenow={progress}
          aria-valuemin={0}
          aria-valuemax={100}
          className="h-2 w-full overflow-hidden rounded-[var(--radius-full)] bg-muted"
        >
          <div
            className="h-full bg-primary transition-all"
            style={{ width: `${progress}%` }}
          />
        </div>
      )}

      {status === "error" && error && (
        <p role="alert" className="text-body-md text-destructive">
          {error}
        </p>
      )}

      <Button type="submit" disabled={!fileName || isUploading}>
        {isUploading ? `Enviando... ${progress}%` : "Enviar vídeo"}
      </Button>
    </form>
  );
}
