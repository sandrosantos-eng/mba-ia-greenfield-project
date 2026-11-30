"use client";

import { useCallback, useRef, useState } from "react";
import { Upload } from "tus-js-client";

export type UploadStatus = "idle" | "uploading" | "success" | "error";

export interface UseVideoUploadState {
  status: UploadStatus;
  progress: number; // 0–100
  videoId: string | null;
  error: string | null;
  start: (file: File) => void;
}

const CHUNK_SIZE = 8 * 1024 * 1024; // matches the backend's @tus/s3-store partSize (phase-03-videos/TD-01)

/**
 * Thin, Promise/React-friendly wrapper around `tus-js-client`
 * (phase-03-videos-frontend/TD-02). Points at the same-origin BFF proxy
 * (`/api/videos/upload`, TD-01) — never at the upstream NestJS URL.
 */
export function useVideoUpload(): UseVideoUploadState {
  const [status, setStatus] = useState<UploadStatus>("idle");
  const [progress, setProgress] = useState(0);
  const [videoId, setVideoId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const uploadRef = useRef<Upload | null>(null);

  const start = useCallback((file: File) => {
    setStatus("uploading");
    setProgress(0);
    setVideoId(null);
    setError(null);

    const upload = new Upload(file, {
      endpoint: "/api/videos/upload",
      chunkSize: CHUNK_SIZE,
      retryDelays: [0, 1000, 3000, 5000],
      metadata: { filename: file.name, filetype: file.type },
      onError: (uploadError) => {
        setStatus("error");
        setError(uploadError.message);
      },
      onProgress: (bytesUploaded, bytesTotal) => {
        setProgress(Math.round((bytesUploaded / bytesTotal) * 100));
      },
      onAfterResponse: (_req, res) => {
        // `X-Video-Id` is set by the backend on the initial create response
        // (phase-03-videos-frontend/OQ-1) — the tus protocol's own success
        // response only carries `Location` (storageKey, not Video.id).
        const id = res.getHeader("X-Video-Id");
        if (id) setVideoId(id);
      },
      onSuccess: () => {
        setStatus("success");
        setProgress(100);
      },
    });

    uploadRef.current = upload;

    // Resume a previous upload of the same file, if one exists (tus-js-client
    // fingerprints by file name/size/type — this is the resumability this
    // library was chosen for, per TD-02).
    upload.findPreviousUploads().then((previousUploads) => {
      if (previousUploads.length > 0) {
        upload.resumeFromPreviousUpload(previousUploads[0]);
      }
      upload.start();
    });
  }, []);

  return { status, progress, videoId, error, start };
}
