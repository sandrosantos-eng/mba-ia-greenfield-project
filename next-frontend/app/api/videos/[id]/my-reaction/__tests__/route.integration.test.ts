import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { READY_VIDEO_ID } from "@/mocks/handlers/videos";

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

let GET: (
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
  ({ GET } = await import("@/app/api/videos/[id]/my-reaction/route"));
  ({ setSession } = await import("@/lib/auth/session"));
});

beforeEach(() => {
  cookieMap.clear();
});

function makeRequest(id: string) {
  return GET(new Request(`http://localhost/api/videos/${id}/my-reaction`), {
    params: Promise.resolve({ id }),
  });
}

describe("GET /api/videos/[id]/my-reaction", () => {
  it("returns 401 without a session", async () => {
    const res = await makeRequest(READY_VIDEO_ID);
    expect(res.status).toBe(401);
  });

  it("returns null when the user has not reacted", async () => {
    await setSession({
      accessToken: "at-abc",
      refreshToken: "rt-xyz",
      userId: "user-1",
      email: "alice@example.com",
      channelSlug: "alice-channel",
    });

    const res = await makeRequest(READY_VIDEO_ID);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { type: string | null };
    expect(body.type).toBeNull();
  });
});
