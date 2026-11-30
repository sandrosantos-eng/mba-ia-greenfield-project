import { NextResponse } from "next/server";

import type { ApiErrorEnvelope } from "@/lib/api/contracts";
import { upstream } from "@/lib/api/upstream";
import { getSession } from "@/lib/auth/session";

/**
 * Comment-deletion proxy (phase-06-social-interactions). Owner-only
 * upstream — `Authorization` is injected server-side from the session.
 */
export async function DELETE(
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

  const { error, response } = await upstream.DELETE("/comments/{id}", {
    params: { path: { id } },
    headers: { Authorization: `Bearer ${session.accessToken}` },
  });

  if (error) {
    return NextResponse.json<ApiErrorEnvelope>(error as ApiErrorEnvelope, {
      status: response.status,
    });
  }

  return new NextResponse(null, { status: 204 });
}
