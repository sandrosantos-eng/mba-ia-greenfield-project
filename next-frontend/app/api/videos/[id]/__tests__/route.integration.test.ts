import { describe, it, expect, beforeAll } from "vitest";
import {
  READY_VIDEO_ID,
  NOT_FOUND_VIDEO_ID,
} from "@/mocks/handlers/videos";

let GET: (
  req: Request,
  ctx: { params: Promise<{ id: string }> }
) => Promise<Response>;

beforeAll(async () => {
  ({ GET } = await import("@/app/api/videos/[id]/route"));
});

function makeRequest(id: string) {
  return GET(new Request(`http://localhost/api/videos/${id}`), {
    params: Promise.resolve({ id }),
  });
}

describe("GET /api/videos/[id]", () => {
  it("returns the typed video status body for an existing video", async () => {
    const res = await makeRequest(READY_VIDEO_ID);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ id: READY_VIDEO_ID, status: "ready" });
  });

  it("propagates the 404 error envelope for a missing video", async () => {
    const res = await makeRequest(NOT_FOUND_VIDEO_ID);
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body).toMatchObject({ statusCode: 404, error: "VIDEO_NOT_FOUND" });
  });
});
