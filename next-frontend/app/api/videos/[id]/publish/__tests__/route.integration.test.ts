import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import {
  READY_VIDEO_ID,
  PROCESSING_VIDEO_ID,
  NOT_FOUND_VIDEO_ID,
} from "@/mocks/handlers/videos";

const cookieMap = new Map<string, string>();

vi.mock("next/headers", () => ({
  cookies: vi.fn().mockResolvedValue({
    get: (name: string) =>
      cookieMap.has(name) ? { name, value: cookieMap.get(name)! } : undefined,
    set: (name: string, value: string) => {
      cookieMap.set(name, value);
    },
    delete: (name: string) => {
      cookieMap.delete(name);
    },
  }),
}));

let POST: (
  req: Request,
  ctx: { params: Promise<{ id: string }> }
) => Promise<Response>;
let setSession: (data: {
  accessToken: string;
  refreshToken: string;
  userId: string;
  email: string;
  channelSlug: string;
}) => Promise<void>;

beforeAll(async () => {
  ({ POST } = await import("@/app/api/videos/[id]/publish/route"));
  ({ setSession } = await import("@/lib/auth/session"));
});

beforeEach(() => {
  cookieMap.clear();
});

function makeRequest(id: string) {
  return POST(new Request(`http://localhost/api/videos/${id}/publish`, { method: "POST" }), {
    params: Promise.resolve({ id }),
  });
}

describe("POST /api/videos/[id]/publish", () => {
  it("returns 401 without a session", async () => {
    const res = await makeRequest(READY_VIDEO_ID);
    expect(res.status).toBe(401);
  });

  it("returns 409 when the video has no title (reserved fixture has none)", async () => {
    await setSession({
      accessToken: "at-abc",
      refreshToken: "rt-xyz",
      userId: "user-1",
      email: "alice@example.com",
      channelSlug: "alice-channel",
    });

    const res = await makeRequest(PROCESSING_VIDEO_ID);
    expect(res.status).toBe(409);
  });

  it("propagates the 404 error envelope for a missing video", async () => {
    await setSession({
      accessToken: "at-abc",
      refreshToken: "rt-xyz",
      userId: "user-1",
      email: "alice@example.com",
      channelSlug: "alice-channel",
    });

    const res = await makeRequest(NOT_FOUND_VIDEO_ID);
    expect(res.status).toBe(404);
  });
});
