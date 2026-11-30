import { http, HttpResponse } from "msw";

import type {
  ApiErrorEnvelope,
  ChannelProfile,
  FollowedChannel,
  PublicChannel,
} from "@/lib/api/contracts";
import { env } from "@/lib/env";

export const FIXTURE_CHANNEL: ChannelProfile = {
  id: "channel-fixture-id",
  name: "Alice",
  nickname: "alice-channel",
  description: null,
};

let fixtureSubscribersCount = 0;
let isFixtureSubscribed = false;

function errorEnvelope(
  statusCode: number,
  error: string,
  message: string
): ApiErrorEnvelope {
  return { statusCode, error, message, code: null };
}

export const handlers = [
  // GET /channels/me
  http.get(`${env.API_URL}/channels/me`, () => {
    return HttpResponse.json<ChannelProfile>(FIXTURE_CHANNEL);
  }),

  // GET /channels/me/videos
  http.get(`${env.API_URL}/channels/me/videos`, () => {
    return HttpResponse.json([]);
  }),

  // PATCH /channels/me
  http.patch(`${env.API_URL}/channels/me`, async ({ request }) => {
    const patch = (await request.json()) as Partial<ChannelProfile>;
    Object.assign(FIXTURE_CHANNEL, patch);
    return HttpResponse.json<ChannelProfile>(FIXTURE_CHANNEL);
  }),

  // GET /channels/:nickname
  http.get(`${env.API_URL}/channels/:nickname`, ({ params }) => {
    if (params.nickname !== FIXTURE_CHANNEL.nickname) {
      return HttpResponse.json(
        errorEnvelope(404, "CHANNEL_NOT_FOUND", "Channel not found"),
        { status: 404 }
      );
    }
    return HttpResponse.json<PublicChannel>({
      ...FIXTURE_CHANNEL,
      subscribersCount: fixtureSubscribersCount,
      videos: [],
    });
  }),

  // GET /channels/:nickname/subscription-status (phase-06-social-interactions)
  http.get(`${env.API_URL}/channels/:nickname/subscription-status`, () => {
    return HttpResponse.json({ subscribed: isFixtureSubscribed });
  }),

  // POST /channels/:nickname/subscribe (phase-06-social-interactions)
  http.post(`${env.API_URL}/channels/:nickname/subscribe`, () => {
    if (!isFixtureSubscribed) {
      isFixtureSubscribed = true;
      fixtureSubscribersCount += 1;
    }
    return new HttpResponse(null, { status: 204 });
  }),

  // DELETE /channels/:nickname/subscribe (phase-06-social-interactions)
  http.delete(`${env.API_URL}/channels/:nickname/subscribe`, () => {
    if (isFixtureSubscribed) {
      isFixtureSubscribed = false;
      fixtureSubscribersCount -= 1;
    }
    return new HttpResponse(null, { status: 204 });
  }),

  // GET /channels/me/subscriptions (phase-06-social-interactions)
  http.get(`${env.API_URL}/channels/me/subscriptions`, () => {
    return HttpResponse.json<FollowedChannel[]>(
      isFixtureSubscribed ? [{ ...FIXTURE_CHANNEL }] : []
    );
  }),
];
