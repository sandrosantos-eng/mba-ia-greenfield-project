// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";

const { instances, MockUpload } = vi.hoisted(() => {
  const instances: Array<{
    options: Record<string, unknown>;
    findPreviousUploads: () => Promise<unknown[]>;
    resumeFromPreviousUpload: (u: unknown) => void;
    start: () => void;
  }> = [];

  class MockUpload {
    options: Record<string, unknown>;
    constructor(_file: File, options: Record<string, unknown>) {
      this.options = options;
      instances.push(this);
    }
    findPreviousUploads = vi.fn().mockResolvedValue([]);
    resumeFromPreviousUpload = vi.fn();
    start = vi.fn();
  }

  return { instances, MockUpload };
});

vi.mock("tus-js-client", () => ({ Upload: MockUpload }));

import { useVideoUpload } from "../use-video-upload";

describe("useVideoUpload", () => {
  beforeEach(() => {
    instances.length = 0;
  });

  it("starts as idle and transitions to uploading on start()", async () => {
    const { result } = renderHook(() => useVideoUpload());
    expect(result.current.status).toBe("idle");

    act(() => {
      result.current.start(new File(["content"], "video.mp4"));
    });

    await waitFor(() => expect(result.current.status).toBe("uploading"));
    expect(instances).toHaveLength(1);
    expect(instances[0].options.endpoint).toBe("/api/videos/upload");
  });

  it("reflects progress via onProgress and the real Video.id via onAfterResponse's X-Video-Id header", async () => {
    const { result } = renderHook(() => useVideoUpload());

    act(() => {
      result.current.start(new File(["content"], "video.mp4"));
    });
    await waitFor(() => expect(instances).toHaveLength(1));

    const { onProgress, onAfterResponse, onSuccess } = instances[0]
      .options as {
      onProgress: (uploaded: number, total: number) => void;
      onAfterResponse: (
        req: unknown,
        res: { getHeader: (name: string) => string | null }
      ) => void;
      onSuccess: () => void;
    };

    act(() => onProgress(50, 100));
    await waitFor(() => expect(result.current.progress).toBe(50));

    act(() =>
      onAfterResponse(
        {},
        { getHeader: (name) => (name === "X-Video-Id" ? "video-123" : null) }
      )
    );
    await waitFor(() => expect(result.current.videoId).toBe("video-123"));

    act(() => onSuccess());
    await waitFor(() => expect(result.current.status).toBe("success"));
  });

  it("surfaces upload errors via onError", async () => {
    const { result } = renderHook(() => useVideoUpload());

    act(() => {
      result.current.start(new File(["content"], "video.mp4"));
    });
    await waitFor(() => expect(instances).toHaveLength(1));

    const { onError } = instances[0].options as {
      onError: (error: Error) => void;
    };
    act(() => onError(new Error("network failed")));

    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.error).toBe("network failed");
  });
});
