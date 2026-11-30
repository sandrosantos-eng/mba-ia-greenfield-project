import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { READY_VIDEO_ID } from "@/mocks/handlers/videos";
import { resetFixtureComments } from "@/mocks/handlers/comments";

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
  ({ GET, POST } = await import("@/app/api/videos/[id]/comments/route"));
  ({ setSession } = await import("@/lib/auth/session"));
});

beforeEach(() => {
  cookieMap.clear();
  resetFixtureComments();
});

function getComments(id: string) {
  return GET(new Request(`http://localhost/api/videos/${id}/comments`), {
    params: Promise.resolve({ id }),
  });
}

function postComment(id: string, content: string) {
  return POST(
    new Request(`http://localhost/api/videos/${id}/comments`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ content }),
    }),
    { params: Promise.resolve({ id }) }
  );
}

describe("GET /api/videos/[id]/comments", () => {
  it("is accessible anonymously and starts empty", async () => {
    const res = await getComments(READY_VIDEO_ID);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
  });
});

describe("POST /api/videos/[id]/comments", () => {
  it("returns 401 without a session", async () => {
    const res = await postComment(READY_VIDEO_ID, "hi");
    expect(res.status).toBe(401);
  });

  it("creates a comment and makes it visible via the GET proxy", async () => {
    await setSession({
      accessToken: "at-abc",
      refreshToken: "rt-xyz",
      userId: "user-1",
      email: "alice@example.com",
      channelSlug: "alice-channel",
    });

    const created = await postComment(READY_VIDEO_ID, "Great video!");
    expect(created.status).toBe(201);
    const body = await created.json();
    expect(body.content).toBe("Great video!");

    const list = await getComments(READY_VIDEO_ID);
    expect(await list.json()).toHaveLength(1);
  });
});
