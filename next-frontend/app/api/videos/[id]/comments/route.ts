import { NextResponse } from "next/server";

import type { ApiErrorEnvelope, Comment, CreateCommentDto } from "@/lib/api/contracts";
import { upstream } from "@/lib/api/upstream";
import { getSession } from "@/lib/auth/session";

/**
 * Comments-by-video proxy (phase-06-social-interactions). `GET` is a public
 * passthrough; `POST` requires an authenticated session.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const { data, error, response } = await upstream.GET("/videos/{videoId}/comments", {
    params: { path: { videoId: id } },
  });

  if (error) {
    return NextResponse.json<ApiErrorEnvelope>(error as ApiErrorEnvelope, {
      status: response.status,
    });
  }

  return NextResponse.json<Comment[]>(data);
}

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
  const body = (await request.json()) as CreateCommentDto;

  const { data, error, response } = await upstream.POST("/videos/{videoId}/comments", {
    params: { path: { videoId: id } },
    body,
    headers: { Authorization: `Bearer ${session.accessToken}` },
  });

  if (error) {
    return NextResponse.json<ApiErrorEnvelope>(error as ApiErrorEnvelope, {
      status: response.status,
    });
  }

  return NextResponse.json<Comment>(data, { status: 201 });
}
