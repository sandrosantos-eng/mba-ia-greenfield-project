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

let DELETE: (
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
  ({ DELETE } = await import("@/app/api/comments/[id]/route"));
  ({ POST } = await import("@/app/api/videos/[id]/comments/route"));
  ({ setSession } = await import("@/lib/auth/session"));
});

beforeEach(() => {
  cookieMap.clear();
  resetFixtureComments();
});

describe("DELETE /api/comments/[id]", () => {
  it("returns 401 without a session", async () => {
    const res = await DELETE(new Request("http://localhost/api/comments/x", { method: "DELETE" }), {
      params: Promise.resolve({ id: "x" }),
    });
    expect(res.status).toBe(401);
  });

  it("deletes a comment created by the same session", async () => {
    await setSession({
      accessToken: "at-abc",
      refreshToken: "rt-xyz",
      userId: "user-1",
      email: "alice@example.com",
      channelSlug: "alice-channel",
    });

    const created = await POST(
      new Request(`http://localhost/api/videos/${READY_VIDEO_ID}/comments`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ content: "to delete" }),
      }),
      { params: Promise.resolve({ id: READY_VIDEO_ID }) }
    );
    const { id } = await created.json();

    const res = await DELETE(
      new Request(`http://localhost/api/comments/${id}`, { method: "DELETE" }),
      { params: Promise.resolve({ id }) }
    );
    expect(res.status).toBe(204);
  });
});
