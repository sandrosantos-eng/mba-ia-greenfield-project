import { NextResponse } from "next/server";

import type { ApiErrorEnvelope, MyReaction } from "@/lib/api/contracts";
import { upstream } from "@/lib/api/upstream";
import { getSession } from "@/lib/auth/session";

/**
 * Current user's video-reaction proxy (phase-06-social-interactions/TD-03) —
 * used by the client component to highlight the like/dislike buttons on
 * initial load without touching the shared `JwtAuthGuard`.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session.isLoggedIn) {
    return NextResponse.json<ApiErrorEnvelope>(
      { statusCode: 401, error: "UNAUTHORIZED", message: "Login required", code: null },
      { status: 401 }
    );
  }

  const { id } = await params;

  const { data, response } = await upstream.GET("/videos/{id}/my-reaction", {
    params: { path: { id } },
    headers: { Authorization: `Bearer ${session.accessToken}` },
  });

  // This operation's upstream OpenAPI doc only declares the 200 response
  // (no error schema), so openapi-fetch types `error` as `never` — fall
  // back to `response.ok`/`response.status` for the error path instead.
  if (!response.ok || !data) {
    return NextResponse.json<ApiErrorEnvelope>(
      {
        statusCode: response.status,
        error: "UPSTREAM_ERROR",
        message: "Failed to fetch the current reaction",
        code: null,
      },
      { status: response.status }
    );
  }

  return NextResponse.json<MyReaction>(data);
}
