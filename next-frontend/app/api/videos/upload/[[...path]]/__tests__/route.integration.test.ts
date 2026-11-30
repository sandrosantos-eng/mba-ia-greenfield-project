import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { server } from "@/mocks/server";
import { http, HttpResponse } from "msw";
import { env } from "@/lib/env";

// Cookie store mock for iron-session (same pattern as session.test.ts).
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
  ctx: { params: Promise<{ path?: string[] }> }
) => Promise<Response>;
let POST: typeof GET;
let setSession: (data: {
  accessToken: string;
  refreshToken: string;
  userId: string;
  email: string;
  channelSlug: string;
}) => Promise<void>;

beforeAll(async () => {
  ({ GET, POST } = await import("@/app/api/videos/upload/[[...path]]/route"));
  ({ setSession } = await import("@/lib/auth/session"));
});

beforeEach(() => {
  cookieMap.clear();
});

function makeRequest(path: string[], init?: RequestInit) {
  const url = `http://localhost/api/videos/upload${
    path.length > 0 ? `/${path.join("/")}` : ""
  }`;
  return { request: new Request(url, init), params: Promise.resolve({ path }) };
}

describe("tus proxy /api/videos/upload/[[...path]]", () => {
  it("returns 401 without a session and never calls upstream", async () => {
    const upstreamSpy = vi.fn();
    server.use(
      http.post(`${env.API_URL}/videos/upload`, () => {
        upstreamSpy();
        return new HttpResponse(null, { status: 201 });
      })
    );

    const { request, params } = makeRequest([], { method: "POST" });
    const res = await POST(request, { params });

    expect(res.status).toBe(401);
    expect(upstreamSpy).not.toHaveBeenCalled();
  });

  it("proxies the bare POST (upload-create) and forwards X-Video-Id for a logged-in session", async () => {
    await setSession({
      accessToken: "at-abc",
      refreshToken: "rt-xyz",
      userId: "user-1",
      email: "alice@example.com",
      channelSlug: "alice-channel",
    });

    const { request, params } = makeRequest([], {
      method: "POST",
      headers: { "Tus-Resumable": "1.0.0", "Upload-Length": "1024" },
    });
    const res = await POST(request, { params });

    expect(res.status).toBe(201);
    expect(res.headers.get("x-video-id")).toBeTruthy();
    // The upstream's absolute `Location` (on `env.API_URL`) must be
    // rewritten to a same-origin path — forwarding it verbatim would leak
    // the upstream host to the browser and let tus-js-client bypass this
    // proxy entirely for the subsequent PATCH/HEAD requests.
    expect(res.headers.get("location")).toBe("/api/videos/upload/fixture-upload-id");
  });

  it("proxies PATCH to a sub-path (upload chunk) for a logged-in session", async () => {
    await setSession({
      accessToken: "at-abc",
      refreshToken: "rt-xyz",
      userId: "user-1",
      email: "alice@example.com",
      channelSlug: "alice-channel",
    });

    const url = "http://localhost/api/videos/upload/fixture-upload-id";
    const request = new Request(url, {
      method: "PATCH",
      headers: { "Tus-Resumable": "1.0.0", "Upload-Offset": "0" },
    });
    const { PATCH } = await import("@/app/api/videos/upload/[[...path]]/route");
    const res = await PATCH(request, {
      params: Promise.resolve({ path: ["fixture-upload-id"] }),
    });

    expect(res.status).toBe(204);
  });

  it("does not call upstream GET without a session either", async () => {
    const { request, params } = makeRequest([]);
    const res = await GET(request, { params });
    expect(res.status).toBe(401);
  });
});
