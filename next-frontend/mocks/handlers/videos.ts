import { http, HttpResponse } from "msw";

import type { ApiErrorEnvelope, Video, VideoSuggestion } from "@/lib/api/contracts";
import { env } from "@/lib/env";

// Reserved trigger table (shared with E2E — ids must not collide across test suites).
export const READY_VIDEO_ID = "11111111-1111-1111-1111-111111111111";
export const PROCESSING_VIDEO_ID = "22222222-2222-2222-2222-222222222222";
export const FAILED_VIDEO_ID = "33333333-3333-3333-3333-333333333333";
export const NOT_FOUND_VIDEO_ID = "99999999-9999-9999-9999-999999999999";
export const SUGGESTED_VIDEO_ID = "44444444-4444-4444-4444-444444444444";

const BASE_VIDEO_FIELDS = {
  title: null,
  description: null,
  categoryId: null,
  visibility: "public",
  publishedAt: null,
  viewsCount: 0,
  channel: null,
  likesCount: 0,
  dislikesCount: 0,
} as const;

const FIXTURE_VIDEOS: Record<string, Video> = {
  [READY_VIDEO_ID]: {
    ...BASE_VIDEO_FIELDS,
    id: READY_VIDEO_ID,
    status: "ready",
    originalFilename: "fixture-ready.mp4",
    durationSeconds: 42,
    sizeBytes: 1024,
    createdAt: "2026-01-01T00:00:00.000Z",
    title: "Fixture Ready Video",
    description: "A description used to exercise the expand/collapse UI.",
    viewsCount: 123,
    channel: { id: "channel-1", name: "Fixture Channel", nickname: "fixture-channel" },
  },
  [PROCESSING_VIDEO_ID]: {
    ...BASE_VIDEO_FIELDS,
    id: PROCESSING_VIDEO_ID,
    status: "processing",
    originalFilename: "fixture-processing.mp4",
    durationSeconds: null,
    sizeBytes: 2048,
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  [FAILED_VIDEO_ID]: {
    ...BASE_VIDEO_FIELDS,
    id: FAILED_VIDEO_ID,
    status: "failed",
    originalFilename: "fixture-failed.mp4",
    durationSeconds: null,
    sizeBytes: null,
    createdAt: "2026-01-01T00:00:00.000Z",
  },
};

const FIXTURE_SUGGESTIONS: VideoSuggestion[] = [
  {
    id: SUGGESTED_VIDEO_ID,
    title: "Suggested Video",
    thumbnailKey: null,
    durationSeconds: 99,
    viewsCount: 7,
  },
];

const MY_VIDEO_REACTION: Record<string, "like" | "dislike" | null> = {};

function errorEnvelope(
  statusCode: number,
  error: string,
  message: string
): ApiErrorEnvelope {
  return { statusCode, error, message, code: null };
}

export const handlers = [
  // GET /videos/:id
  http.get(`${env.API_URL}/videos/:id`, ({ params }) => {
    const video = FIXTURE_VIDEOS[params.id as string];
    if (!video) {
      return HttpResponse.json(
        errorEnvelope(404, "VIDEO_NOT_FOUND", "Video not found"),
        { status: 404 }
      );
    }
    return HttpResponse.json<Video>(video);
  }),

  // GET /videos/:id/stream
  http.get(`${env.API_URL}/videos/:id/stream`, ({ params }) => {
    const video = FIXTURE_VIDEOS[params.id as string];
    if (!video) {
      return HttpResponse.json(
        errorEnvelope(404, "VIDEO_NOT_FOUND", "Video not found"),
        { status: 404 }
      );
    }
    if (video.status !== "ready") {
      return HttpResponse.json(
        errorEnvelope(409, "VIDEO_NOT_READY", "Video is not ready yet"),
        { status: 409 }
      );
    }
    return HttpResponse.redirect("https://fixture-storage.example.com/stream.mp4", 302);
  }),

  // GET /videos/:id/download
  http.get(`${env.API_URL}/videos/:id/download`, ({ params }) => {
    const video = FIXTURE_VIDEOS[params.id as string];
    if (!video) {
      return HttpResponse.json(
        errorEnvelope(404, "VIDEO_NOT_FOUND", "Video not found"),
        { status: 404 }
      );
    }
    if (video.status !== "ready") {
      return HttpResponse.json(
        errorEnvelope(409, "VIDEO_NOT_READY", "Video is not ready yet"),
        { status: 409 }
      );
    }
    return HttpResponse.redirect("https://fixture-storage.example.com/download.mp4", 302);
  }),

  // GET /videos/:id/suggestions (phase-05-video-viewing)
  http.get(`${env.API_URL}/videos/:id/suggestions`, ({ params }) => {
    const video = FIXTURE_VIDEOS[params.id as string];
    if (!video) {
      return HttpResponse.json(
        errorEnvelope(404, "VIDEO_NOT_FOUND", "Video not found"),
        { status: 404 }
      );
    }
    return HttpResponse.json<VideoSuggestion[]>(FIXTURE_SUGGESTIONS);
  }),

  // POST /videos/upload (tus create)
  http.post(`${env.API_URL}/videos/upload`, () => {
    return new HttpResponse(null, {
      status: 201,
      headers: {
        "Tus-Resumable": "1.0.0",
        Location: `${env.API_URL}/videos/upload/fixture-upload-id`,
        "X-Video-Id": READY_VIDEO_ID,
      },
    });
  }),

  // PATCH /videos/upload/:uploadId (tus chunk). Must advance `Upload-Offset`
  // by the chunk's byte length on every call — a static "0" makes
  // tus-js-client believe the upload never progresses past the first byte,
  // which loops it indefinitely (it keeps PATCHing the same starting offset
  // forever, since from its perspective the previous PATCH made no progress).
  http.patch(`${env.API_URL}/videos/upload/:uploadId`, async ({ request }) => {
    const startOffset = Number(request.headers.get("upload-offset") ?? "0");
    const chunk = await request.arrayBuffer();
    const newOffset = startOffset + chunk.byteLength;
    return new HttpResponse(null, {
      status: 204,
      headers: {
        "Tus-Resumable": "1.0.0",
        "Upload-Offset": String(newOffset),
      },
    });
  }),

  // PATCH /videos/:id (phase-04-channel-management)
  http.patch(`${env.API_URL}/videos/:id`, async ({ params, request }) => {
    const video = FIXTURE_VIDEOS[params.id as string];
    if (!video) {
      return HttpResponse.json(
        errorEnvelope(404, "VIDEO_NOT_FOUND", "Video not found"),
        { status: 404 }
      );
    }
    const patch = (await request.json()) as Partial<Video>;
    const updated = { ...video, ...patch };
    FIXTURE_VIDEOS[params.id as string] = updated;
    return HttpResponse.json<Video>(updated);
  }),

  // POST /videos/:id/publish (phase-04-channel-management)
  http.post(`${env.API_URL}/videos/:id/publish`, ({ params }) => {
    const video = FIXTURE_VIDEOS[params.id as string];
    if (!video) {
      return HttpResponse.json(
        errorEnvelope(404, "VIDEO_NOT_FOUND", "Video not found"),
        { status: 404 }
      );
    }
    if (video.status !== "ready" || !video.title) {
      return HttpResponse.json(
        errorEnvelope(
          409,
          "VIDEO_NOT_PUBLISHABLE",
          "Video is not ready or has no title"
        ),
        { status: 409 }
      );
    }
    const updated = { ...video, publishedAt: video.publishedAt ?? new Date().toISOString() };
    FIXTURE_VIDEOS[params.id as string] = updated;
    return HttpResponse.json<Video>(updated);
  }),

  // POST /videos/:id/thumbnail (phase-04-channel-management)
  http.post(`${env.API_URL}/videos/:id/thumbnail`, ({ params }) => {
    const video = FIXTURE_VIDEOS[params.id as string];
    if (!video) {
      return HttpResponse.json(
        errorEnvelope(404, "VIDEO_NOT_FOUND", "Video not found"),
        { status: 404 }
      );
    }
    return HttpResponse.json<Video>(video);
  }),

  // POST /videos/:id/reactions (phase-06-social-interactions)
  http.post(`${env.API_URL}/videos/:id/reactions`, async ({ params, request }) => {
    const video = FIXTURE_VIDEOS[params.id as string];
    if (!video) {
      return HttpResponse.json(
        errorEnvelope(404, "VIDEO_NOT_FOUND", "Video not found"),
        { status: 404 }
      );
    }
    const { type } = (await request.json()) as { type: "like" | "dislike" };
    const previous = MY_VIDEO_REACTION[params.id as string] ?? null;

    if (previous === type) {
      MY_VIDEO_REACTION[params.id as string] = null;
      if (type === "like") video.likesCount -= 1;
      else video.dislikesCount -= 1;
    } else {
      MY_VIDEO_REACTION[params.id as string] = type;
      if (type === "like") video.likesCount += 1;
      else video.dislikesCount += 1;
      if (previous === "like") video.likesCount -= 1;
      if (previous === "dislike") video.dislikesCount -= 1;
    }

    return new HttpResponse(null, { status: 204 });
  }),

  // GET /videos/:id/my-reaction (phase-06-social-interactions)
  http.get(`${env.API_URL}/videos/:id/my-reaction`, ({ params }) => {
    return HttpResponse.json({
      type: MY_VIDEO_REACTION[params.id as string] ?? null,
    });
  }),
];
