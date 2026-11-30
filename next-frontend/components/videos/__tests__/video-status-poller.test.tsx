// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

import type { Video } from "@/lib/api/contracts";
import { VideoStatusPoller } from "../video-status-poller";

const PROCESSING: Video = {
  id: "vid-1",
  status: "processing",
  originalFilename: "video.mp4",
  durationSeconds: null,
  sizeBytes: 100,
  createdAt: "2026-01-01T00:00:00.000Z",
  title: null,
  description: null,
  categoryId: null,
  visibility: "public",
  publishedAt: null,
  viewsCount: 0,
  likesCount: 0,
  dislikesCount: 0,
  channel: null,
};

const READY: Video = { ...PROCESSING, status: "ready", durationSeconds: 10 };

describe("<VideoStatusPoller />", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("renders a status message while processing and polls /api/videos/[id]", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: true, json: async () => PROCESSING });
    vi.stubGlobal("fetch", fetchMock);

    render(<VideoStatusPoller videoId="vid-1" initialVideo={PROCESSING} />);
    expect(screen.getByRole("status")).toHaveTextContent(/processando/i);

    await vi.advanceTimersByTimeAsync(2000);
    expect(fetchMock).toHaveBeenCalledWith("/api/videos/vid-1");
  });

  it("switches to the player once the polled status becomes ready", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: true, json: async () => READY });
    vi.stubGlobal("fetch", fetchMock);

    render(<VideoStatusPoller videoId="vid-1" initialVideo={PROCESSING} />);

    await vi.advanceTimersByTimeAsync(2000);
    await vi.advanceTimersByTimeAsync(0);
    expect(screen.getByRole("link", { name: /baixar/i })).toBeInTheDocument();
  });

  it("renders the player immediately when the initial video is already ready (no polling)", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    render(<VideoStatusPoller videoId="vid-1" initialVideo={READY} />);
    expect(screen.getByRole("link", { name: /baixar/i })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
