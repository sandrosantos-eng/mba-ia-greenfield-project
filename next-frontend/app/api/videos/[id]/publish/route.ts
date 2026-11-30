import { NextResponse } from "next/server";

import type { ApiErrorEnvelope, Video } from "@/lib/api/contracts";
import { upstream } from "@/lib/api/upstream";
import { getSession } from "@/lib/auth/session";

/**
 * Publish proxy (phase-04-channel-management). Owner-only upstream —
 * `Authorization` is injected server-side from the session.
 */
export async function POST(
  _request: Request,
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

  const { data, error, response } = await upstream.POST("/videos/{id}/publish", {
    params: { path: { id } },
    headers: { Authorization: `Bearer ${session.accessToken}` },
  });

  if (error) {
    return NextResponse.json<ApiErrorEnvelope>(error as ApiErrorEnvelope, {
      status: response.status,
    });
  }

  return NextResponse.json<Video>(data);
}
