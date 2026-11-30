import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { FIXTURE_CHANNEL } from "@/mocks/handlers/channels";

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
  ctx: { params: Promise<{ nickname: string }> }
) => Promise<Response>;
let DELETE: (
  req: Request,
  ctx: { params: Promise<{ nickname: string }> }
) => Promise<Response>;
let setSession: (data: {
  accessToken: string;
  refreshToken: string;
  userId: string;
  email: string;
  channelSlug: string;
}) => Promise<void>;

beforeAll(async () => {
  ({ POST, DELETE } = await import("@/app/api/channels/[nickname]/subscribe/route"));
  ({ setSession } = await import("@/lib/auth/session"));
});

beforeEach(() => {
  cookieMap.clear();
});

describe("POST & DELETE /api/channels/[nickname]/subscribe", () => {
  it("requires authentication for both operations", async () => {
    const postRes = await POST(
      new Request(`http://localhost/api/channels/${FIXTURE_CHANNEL.nickname}/subscribe`, {
        method: "POST",
      }),
      { params: Promise.resolve({ nickname: FIXTURE_CHANNEL.nickname }) }
    );
    expect(postRes.status).toBe(401);

    const deleteRes = await DELETE(
      new Request(`http://localhost/api/channels/${FIXTURE_CHANNEL.nickname}/subscribe`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ nickname: FIXTURE_CHANNEL.nickname }) }
    );
    expect(deleteRes.status).toBe(401);
  });

  it("subscribes then unsubscribes with a session", async () => {
    await setSession({
      accessToken: "at-abc",
      refreshToken: "rt-xyz",
      userId: "user-1",
      email: "alice@example.com",
      channelSlug: "alice-channel",
    });

    const postRes = await POST(
      new Request(`http://localhost/api/channels/${FIXTURE_CHANNEL.nickname}/subscribe`, {
        method: "POST",
      }),
      { params: Promise.resolve({ nickname: FIXTURE_CHANNEL.nickname }) }
    );
    expect(postRes.status).toBe(204);

    const deleteRes = await DELETE(
      new Request(`http://localhost/api/channels/${FIXTURE_CHANNEL.nickname}/subscribe`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ nickname: FIXTURE_CHANNEL.nickname }) }
    );
    expect(deleteRes.status).toBe(204);
  });
});
