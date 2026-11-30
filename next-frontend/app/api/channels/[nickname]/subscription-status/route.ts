import { NextResponse } from "next/server";

import type { ApiErrorEnvelope, SubscriptionStatus } from "@/lib/api/contracts";
import { upstream } from "@/lib/api/upstream";
import { getSession } from "@/lib/auth/session";

/**
 * Current user's subscription-status proxy (phase-06-social-interactions/TD-03)
 * — used to render the subscribe/unsubscribe button correctly on initial
 * load without touching the shared `JwtAuthGuard`.
 */
export async function GET(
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

  const { data, error, response } = await upstream.GET(
    "/channels/{nickname}/subscription-status",
    {
      params: { path: { nickname } },
      headers: { Authorization: `Bearer ${session.accessToken}` },
    }
  );

  if (error) {
    return NextResponse.json<ApiErrorEnvelope>(error as ApiErrorEnvelope, {
      status: response.status,
    });
  }

  return NextResponse.json<SubscriptionStatus>(data);
}
