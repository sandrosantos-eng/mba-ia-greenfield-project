import { NextResponse } from "next/server";

import type { ApiErrorEnvelope, ChannelProfile, UpdateChannelDto } from "@/lib/api/contracts";
import { upstream } from "@/lib/api/upstream";
import { getSession } from "@/lib/auth/session";

/**
 * Channel-edit proxy (phase-04-channel-management). `Authorization` is
 * injected server-side from the session. On a successful nickname change,
 * the session's `channelSlug` is updated too so links to "my public
 * channel" keep working without a re-login.
 */
export async function PATCH(request: Request) {
  const session = await getSession();
  if (!session.isLoggedIn) {
    return NextResponse.json<ApiErrorEnvelope>(
      { statusCode: 401, error: "UNAUTHORIZED", message: "Login required" },
      { status: 401 }
    );
  }

  const body = (await request.json()) as UpdateChannelDto;

  const { data, error, response } = await upstream.PATCH("/channels/me", {
    body,
    headers: { Authorization: `Bearer ${session.accessToken}` },
  });

  if (error) {
    return NextResponse.json<ApiErrorEnvelope>(error as ApiErrorEnvelope, {
      status: response.status,
    });
  }

  if (data.nickname !== session.channelSlug) {
    session.channelSlug = data.nickname;
    await session.save();
  }

  return NextResponse.json<ChannelProfile>(data);
}
