import { NextResponse } from "next/server";

import type { ApiErrorEnvelope, Video } from "@/lib/api/contracts";
import { env } from "@/lib/env";
import { getSession } from "@/lib/auth/session";

/**
 * Thumbnail-upload proxy (phase-04-channel-management). A raw `fetch` relay
 * (like the tus proxy, `../../upload/[[...path]]/route.ts`) rather than the
 * typed `upstream` client, since the typed client doesn't model
 * `multipart/form-data` bodies — the incoming `multipart/form-data` body
 * (with its boundary, carried in `content-type`) is forwarded byte-for-byte.
 * `Authorization` is injected server-side from the session.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session.isLoggedIn) {
    return NextResponse.json<ApiErrorEnvelope>(
      { statusCode: 401, error: "UNAUTHORIZED", message: "Login required" },
      { status: 401 }
    );
  }

  const { id } = await params;
  const contentType = request.headers.get("content-type");

  const upstreamResponse = await fetch(
    `${env.API_URL}/videos/${id}/thumbnail`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        ...(contentType ? { "content-type": contentType } : {}),
      },
      body: request.body,
      // @ts-expect-error -- `duplex` is required by undici for streamed request bodies but missing from the DOM `RequestInit` type.
      duplex: "half",
    }
  );

  const body = (await upstreamResponse.json().catch(() => null)) as
    | Video
    | ApiErrorEnvelope
    | null;

  return NextResponse.json(
    body ?? {
      statusCode: upstreamResponse.status,
      error: "UPSTREAM_ERROR",
      message: "Unexpected upstream response",
    },
    { status: upstreamResponse.status }
  );
}
