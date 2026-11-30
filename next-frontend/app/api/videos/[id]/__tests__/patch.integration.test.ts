import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { READY_VIDEO_ID, NOT_FOUND_VIDEO_ID } from "@/mocks/handlers/videos";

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

let PATCH: (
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
  ({ PATCH } = await import("@/app/api/videos/[id]/route"));
  ({ setSession } = await import("@/lib/auth/session"));
});

beforeEach(() => {
  cookieMap.clear();
});

function makeRequest(id: string, body: Record<string, unknown>) {
  return PATCH(
    new Request(`http://localhost/api/videos/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) }
  );
}

describe("PATCH /api/videos/[id]", () => {
  it("returns 401 without a session", async () => {
    const res = await makeRequest(READY_VIDEO_ID, { title: "x" });
    expect(res.status).toBe(401);
  });

  it("updates metadata for a logged-in session", async () => {
    await setSession({
      accessToken: "at-abc",
      refreshToken: "rt-xyz",
      userId: "user-1",
      email: "alice@example.com",
      channelSlug: "alice-channel",
    });

    const res = await makeRequest(READY_VIDEO_ID, {
      title: "My Title",
      visibility: "unlisted",
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.title).toBe("My Title");
    expect(body.visibility).toBe("unlisted");
  });

  it("propagates the 404 error envelope for a missing video", async () => {
    await setSession({
      accessToken: "at-abc",
      refreshToken: "rt-xyz",
      userId: "user-1",
      email: "alice@example.com",
      channelSlug: "alice-channel",
    });

    const res = await makeRequest(NOT_FOUND_VIDEO_ID, { title: "x" });
    expect(res.status).toBe(404);
  });
});
