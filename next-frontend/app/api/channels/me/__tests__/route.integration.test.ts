import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";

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

let PATCH: (req: Request) => Promise<Response>;
let setSession: (data: {
  accessToken: string;
  refreshToken: string;
  userId: string;
  email: string;
  channelSlug: string;
}) => Promise<void>;
let getSession: () => Promise<{ channelSlug: string }>;

beforeAll(async () => {
  ({ PATCH } = await import("@/app/api/channels/me/route"));
  ({ setSession, getSession } = await import("@/lib/auth/session"));
});

beforeEach(() => {
  cookieMap.clear();
});

function makeRequest(body: Record<string, unknown>) {
  return PATCH(
    new Request("http://localhost/api/channels/me", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    })
  );
}

describe("PATCH /api/channels/me", () => {
  it("returns 401 without a session", async () => {
    const res = await makeRequest({ name: "New Name" });
    expect(res.status).toBe(401);
  });

  it("updates the channel and refreshes the session's channelSlug on a nickname change", async () => {
    await setSession({
      accessToken: "at-abc",
      refreshToken: "rt-xyz",
      userId: "user-1",
      email: "alice@example.com",
      channelSlug: "alice-channel",
    });

    const res = await makeRequest({ nickname: "new_nickname" });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.nickname).toBe("new_nickname");

    const session = await getSession();
    expect(session.channelSlug).toBe("new_nickname");
  });
});
