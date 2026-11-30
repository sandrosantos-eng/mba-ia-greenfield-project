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

let GET: (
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
  ({ GET } = await import("@/app/api/channels/[nickname]/subscription-status/route"));
  ({ setSession } = await import("@/lib/auth/session"));
});

beforeEach(() => {
  cookieMap.clear();
});

describe("GET /api/channels/[nickname]/subscription-status", () => {
  it("returns 401 without a session", async () => {
    const res = await GET(new Request("http://localhost/api/channels/x/subscription-status"), {
      params: Promise.resolve({ nickname: FIXTURE_CHANNEL.nickname }),
    });
    expect(res.status).toBe(401);
  });

  it("returns subscribed:false by default with a session", async () => {
    await setSession({
      accessToken: "at-abc",
      refreshToken: "rt-xyz",
      userId: "user-1",
      email: "alice@example.com",
      channelSlug: "alice-channel",
    });

    const res = await GET(new Request("http://localhost/api/channels/x/subscription-status"), {
      params: Promise.resolve({ nickname: FIXTURE_CHANNEL.nickname }),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ subscribed: false });
  });
});
