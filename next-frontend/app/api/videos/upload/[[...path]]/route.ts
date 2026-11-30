import { NextResponse } from "next/server";

import { env } from "@/lib/env";
import { getSession } from "@/lib/auth/session";

/**
 * tus protocol proxy (phase-03-videos-frontend/TD-01). The browser's tus
 * client (`tus-js-client`) talks only to this same-origin Route Handler —
 * the upstream NestJS URL never reaches the client (strict BFF,
 * `next-frontend-config-base/TD-03`). Each tus request is already bounded
 * (~8MB, the backend's `@tus/s3-store` `partSize`), so forwarding it is a
 * thin, non-buffering relay rather than a full-file proxy.
 *
 * Only tus-relevant request headers are forwarded upstream — `Authorization`
 * is injected server-side from the session rather than trusted from the
 * client, since the upload endpoint requires authentication
 * (`phase-03-videos/TD-05`).
 */
const FORWARDED_REQUEST_HEADERS = [
  "tus-resumable",
  "upload-length",
  "upload-offset",
  "upload-metadata",
  "upload-defer-length",
  "upload-concat",
  "content-type",
  "x-http-method-override",
];

const FORWARDED_RESPONSE_HEADERS = [
  "tus-resumable",
  "tus-version",
  "tus-extension",
  "tus-max-size",
  "upload-offset",
  "upload-length",
  "upload-metadata",
  "upload-concat",
  "location",
  "content-type",
  "x-video-id",
];

async function proxy(
  request: Request,
  { params }: { params: Promise<{ path?: string[] }> }
): Promise<Response> {
  const session = await getSession();
  if (!session.isLoggedIn) {
    return NextResponse.json(
      { statusCode: 401, error: "UNAUTHORIZED", message: "Login required" },
      { status: 401 }
    );
  }

  const { path } = await params;
  const upstreamUrl = `${env.API_URL}/videos/upload${
    path && path.length > 0 ? `/${path.join("/")}` : ""
  }`;

  const headers = new Headers();
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  headers.set("Authorization", `Bearer ${session.accessToken}`);

  const upstreamResponse = await fetch(upstreamUrl, {
    method: request.method,
    headers,
    // Request bodies are tus chunks (bounded by partSize) — streamed
    // through, never buffered fully in memory.
    body:
      request.method === "GET" || request.method === "HEAD"
        ? undefined
        : request.body,
    // @ts-expect-error -- `duplex` is required by undici for streamed request bodies but missing from the DOM `RequestInit` type.
    duplex: "half",
  });

  const responseHeaders = new Headers();
  for (const name of FORWARDED_RESPONSE_HEADERS) {
    const value = upstreamResponse.headers.get(name);
    if (value !== null) responseHeaders.set(name, value);
  }

  // The upstream's `Location` header (tus create response) is an absolute
  // URL on `env.API_URL` — forwarding it verbatim would leak the upstream
  // host to the browser and break the "strict BFF" contract above:
  // `tus-js-client` would then PATCH/HEAD that absolute URL directly,
  // bypassing this same-origin proxy entirely (and failing outright when
  // the upstream host, e.g. `host.docker.internal`, isn't reachable/correct
  // from the browser's network context). Rewrite it to a same-origin path.
  const location = responseHeaders.get("location");
  if (location) {
    const uploadId = location.split("/videos/upload/")[1];
    if (uploadId) {
      responseHeaders.set("location", `/api/videos/upload/${uploadId}`);
    }
  }

  const body =
    upstreamResponse.status === 204
      ? null
      : await upstreamResponse.arrayBuffer();

  return new Response(body, {
    status: upstreamResponse.status,
    headers: responseHeaders,
  });
}

export {
  proxy as GET,
  proxy as POST,
  proxy as PATCH,
  proxy as HEAD,
  proxy as DELETE,
  proxy as OPTIONS,
};
