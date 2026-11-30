import { NextResponse } from "next/server";

import type { ApiErrorEnvelope, UpdateVideoDto, Video } from "@/lib/api/contracts";
import { upstream } from "@/lib/api/upstream";
import { getSession } from "@/lib/auth/session";

/**
 * Pass-through status proxy (phase-03-videos-frontend/TD-03). Anonymous —
 * mirrors the upstream `GET /videos/:id`'s `@Public()` access (per
 * `phase-03-videos/TD-06`); no session gate here.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const { data, error, response } = await upstream.GET("/videos/{id}", {
    params: { path: { id } },
  });

  if (error) {
    return NextResponse.json<ApiErrorEnvelope>(error as ApiErrorEnvelope, {
      status: response.status,
    });
  }

  return NextResponse.json<Video>(data);
}

/**
 * Metadata-edit proxy (phase-04-channel-management). Owner-only upstream —
 * `Authorization` is injected server-side from the session, mirroring the
 * tus upload proxy's pattern (phase-03-videos-frontend/TD-01).
 */
export async function PATCH(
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
  const body = (await request.json()) as UpdateVideoDto;

  const { data, error, response } = await upstream.PATCH("/videos/{id}", {
    params: { path: { id } },
    body,
    headers: { Authorization: `Bearer ${session.accessToken}` },
  });

  if (error) {
    return NextResponse.json<ApiErrorEnvelope>(error as ApiErrorEnvelope, {
      status: response.status,
    });
  }

  return NextResponse.json<Video>(data);
}
