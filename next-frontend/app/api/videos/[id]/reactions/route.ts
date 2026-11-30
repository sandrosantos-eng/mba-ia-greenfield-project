import { NextResponse } from "next/server";

import type { ApiErrorEnvelope, CreateReactionDto } from "@/lib/api/contracts";
import { upstream } from "@/lib/api/upstream";
import { getSession } from "@/lib/auth/session";

/**
 * Video-reaction toggle proxy (phase-06-social-interactions/TD-02).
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

  const { error, response } = await upstream.POST("/videos/{id}/reactions", {
    params: { path: { id } },
    body,
    headers: { Authorization: `Bearer ${session.accessToken}` },
  });

  if (error) {
    return NextResponse.json<ApiErrorEnvelope>(error as ApiErrorEnvelope, {
      status: response.status,
    });
  }

  return new NextResponse(null, { status: 204 });
}
