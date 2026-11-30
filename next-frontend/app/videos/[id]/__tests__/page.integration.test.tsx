import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect, vi, beforeAll } from "vitest";

import { READY_VIDEO_ID, NOT_FOUND_VIDEO_ID } from "@/mocks/handlers/videos";

// Rendered with react-dom/server (not @testing-library/react + jsdom) so this
// test can stay in the default node environment — the native `fetch` MSW
// patches is only applied once mocks/setup.ts's beforeAll runs, so the page
// module (which creates the `upstream` openapi-fetch client at import time)
// must be imported lazily inside beforeAll, after that hook has fired.
const { notFoundMock } = vi.hoisted(() => ({
  notFoundMock: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));
vi.mock("next/navigation", () => ({
  notFound: notFoundMock,
}));

// `getSession()` calls `next/headers`'s `cookies()`, which requires a request
// scope unavailable to this RSC-as-plain-function test style — stub it with
// an in-memory, anonymous (logged-out) cookie jar.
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

let VideoPage: (props: {
  params: Promise<{ id: string }>;
}) => Promise<React.ReactElement>;

beforeAll(async () => {
  ({ default: VideoPage } = await import("../page"));
});

describe("VideoPage (RSC)", () => {
  it("renders the filename and the initial video status for an existing video", async () => {
    const element = await VideoPage({
      params: Promise.resolve({ id: READY_VIDEO_ID }),
    });
    const html = renderToStaticMarkup(element);

    expect(html).toContain("Fixture Ready Video");
    expect(html).toContain("Baixar v\u00eddeo");
    expect(html).toContain("123 visualiza\u00e7\u00f5es");
    expect(html).toContain("Fixture Channel");
    expect(html).toContain("Suggested Video");
  });

  it("calls notFound() for a missing video", async () => {
    await expect(
      VideoPage({ params: Promise.resolve({ id: NOT_FOUND_VIDEO_ID }) })
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFoundMock).toHaveBeenCalled();
  });
});
