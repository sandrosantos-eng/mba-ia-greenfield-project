import { NextResponse } from "next/server";

import type { ApiErrorEnvelope } from "@/lib/api/contracts";
import { upstream } from "@/lib/api/upstream";
import { getSession } from "@/lib/auth/session";

/**
 * Channel subscribe/unsubscribe proxy (phase-06-social-interactions/TD-05).
 * Both operations are idempotent upstream. `Authorization` is injected
 * server-side from the session.
 */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ nickname: string }> }
) {
  const session = await getSession();
  if (!session.isLoggedIn) {
    return NextResponse.json<ApiErrorEnvelope>(
      { statusCode: 401, error: "UNAUTHORIZED", message: "Login required", code: null },
      { status: 401 }
    );
  }

  const { nickname } = await params;

  const { error, response } = await upstream.POST("/channels/{nickname}/subscribe", {
    params: { path: { nickname } },
    headers: { Authorization: `Bearer ${session.accessToken}` },
  });

  if (error) {
    return NextResponse.json<ApiErrorEnvelope>(error as ApiErrorEnvelope, {
      status: response.status,
    });
  }

  return new NextResponse(null, { status: 204 });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ nickname: string }> }
) {
  const session = await getSession();
  if (!session.isLoggedIn) {
    return NextResponse.json<ApiErrorEnvelope>(
      { statusCode: 401, error: "UNAUTHORIZED", message: "Login required", code: null },
      { status: 401 }
    );
  }

  const { nickname } = await params;

  const { error, response } = await upstream.DELETE("/channels/{nickname}/subscribe", {
    params: { path: { nickname } },
    headers: { Authorization: `Bearer ${session.accessToken}` },
  });

  if (error) {
    return NextResponse.json<ApiErrorEnvelope>(error as ApiErrorEnvelope, {
      status: response.status,
    });
  }

  return new NextResponse(null, { status: 204 });
}
