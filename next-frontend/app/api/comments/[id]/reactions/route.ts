import { NextResponse } from "next/server";

import type { ApiErrorEnvelope, CreateReactionDto } from "@/lib/api/contracts";
import { upstream } from "@/lib/api/upstream";
import { getSession } from "@/lib/auth/session";

/**
 * Comment-reaction toggle proxy (phase-06-social-interactions/TD-02).
 * `Authorization` is injected server-side from the session.
 */
export async function POST(
  request: Request,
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
  const body = (await request.json()) as CreateReactionDto;

  const { response } = await upstream.POST("/comments/{id}/reactions", {
    params: { path: { id } },
    body,
    headers: { Authorization: `Bearer ${session.accessToken}` },
  });

  // This operation's upstream OpenAPI doc only declares the 204 response
  // (no error schema), so openapi-fetch types `error` as `never` — fall
  // back to `response.ok`/`response.status` for the error path instead.
  if (!response.ok) {
    return NextResponse.json<ApiErrorEnvelope>(
      {
        statusCode: response.status,
        error: "UPSTREAM_ERROR",
        message: "Failed to toggle the comment reaction",
        code: null,
      },
      { status: response.status }
    );
  }

  return new NextResponse(null, { status: 204 });
}
