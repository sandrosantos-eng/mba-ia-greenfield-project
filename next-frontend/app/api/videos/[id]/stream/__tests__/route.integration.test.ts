import { describe, it, expect, beforeAll } from "vitest";
import {
  READY_VIDEO_ID,
  PROCESSING_VIDEO_ID,
  NOT_FOUND_VIDEO_ID,
} from "@/mocks/handlers/videos";

let GET: (
  req: Request,
  ctx: { params: Promise<{ id: string }> }
) => Promise<Response>;

beforeAll(async () => {
  ({ GET } = await import("@/app/api/videos/[id]/stream/route"));
});

function makeRequest(id: string) {
  return GET(new Request(`http://localhost/api/videos/${id}/stream`), {
    params: Promise.resolve({ id }),
  });
}

describe("GET /api/videos/[id]/stream", () => {
  it("re-redirects to the presigned storage URL for a ready video", async () => {
    const res = await makeRequest(READY_VIDEO_ID);
    expect(res.status).toBe(307); // NextResponse.redirect default status
    expect(res.headers.get("location")).toBe(
      "https://fixture-storage.example.com/stream.mp4"
    );
  });

  it("propagates the 409 error envelope when the video is not ready", async () => {
    const res = await makeRequest(PROCESSING_VIDEO_ID);
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body).toMatchObject({ statusCode: 409, error: "VIDEO_NOT_READY" });
  });

  it("propagates the 404 error envelope for a missing video", async () => {
    const res = await makeRequest(NOT_FOUND_VIDEO_ID);
    expect(res.status).toBe(404);
  });
});
