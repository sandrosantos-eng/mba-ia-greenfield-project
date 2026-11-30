import { NextResponse } from "next/server";

import type { ApiErrorEnvelope } from "@/lib/api/contracts";
import { env } from "@/lib/env";

/**
 * Re-redirect to the presigned storage URL (phase-03-videos-frontend/TD-04).
 * The upstream `GET /videos/:id/stream` responds 302 to a time-limited
 * presigned MinIO URL — this Route Handler follows that redirect manually
 * (so it can read the `Location` header) and re-issues its own redirect,
 * rather than proxying the video bytes through Next.js. Anonymous — mirrors
 * the upstream's `@Public()` access.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const upstreamResponse = await fetch(`${env.API_URL}/videos/${id}/stream`, {
    redirect: "manual",
  });

  if (upstreamResponse.status === 302) {
    const location = upstreamResponse.headers.get("location");
    if (location) {
      return NextResponse.redirect(location);
    }
  }

  const body = (await upstreamResponse
    .json()
    .catch(() => null)) as ApiErrorEnvelope | null;

  return NextResponse.json(
    body ?? {
      statusCode: upstreamResponse.status,
      error: "UPSTREAM_ERROR",
      message: "Unexpected upstream response",
    },
    { status: upstreamResponse.status }
  );
}
