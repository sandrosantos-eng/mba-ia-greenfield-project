/**
 * BFF ↔ Components contracts barrel.
 *
 * This file is the **only** module in the project authorized to import `paths`
 * from `./types.gen`. Every Route Handler and every Component consumes BFF
 * shapes via named aliases exported from here — never by indexing `paths`
 * directly elsewhere.
 *
 * Two alias forms by convention:
 *
 * 1. **Pass-through alias** — BFF returns the upstream NestJS shape as-is.
 *    The alias indexes `paths` for the route's success-content type:
 *
 *      export type Video =
 *        paths["/videos/{id}"]["get"]["responses"][200]["content"]["application/json"];
 *
 * 2. **Reshape alias** — BFF projects a subset or composed shape. The alias
 *    name is named-only (does NOT index `paths`), making reshapes greppable
 *    against the wire shape:
 *
 *      export type VideoCard = Pick<Video, "id" | "title" | "thumbnailUrl">;
 *
 * Feature SIs append aliases here as endpoints are wired through the BFF.
 * The barrel starts empty by design.
 */
import type { paths } from "./types.gen";

// ─── Auth ─────────────────────────────────────────────────────────────────────

// Request bodies (fields are empty in the current openapi.json — will expand as the upstream spec grows)
export type RegisterDto =
  paths["/auth/register"]["post"]["requestBody"]["content"]["application/json"];

export type LoginDto =
  paths["/auth/login"]["post"]["requestBody"]["content"]["application/json"];

export type ForgotPasswordDto =
  paths["/auth/forgot-password"]["post"]["requestBody"]["content"]["application/json"];

export type RefreshTokenDto =
  paths["/auth/refresh"]["post"]["requestBody"]["content"]["application/json"];

// Upstream success response bodies
export type RegisterResponse =
  paths["/auth/register"]["post"]["responses"][201]["content"]["application/json"];

// LoginTokenPair: upstream 200 body — BFF reads it to seal into the iron-session cookie;
// tokens never cross to the browser (per phase-02-auth-frontend/TD-02).
export type LoginTokenPair =
  paths["/auth/login"]["post"]["responses"][200]["content"]["application/json"];

export type RefreshTokenPair =
  paths["/auth/refresh"]["post"]["responses"][200]["content"]["application/json"];

// Shared error envelope (all auth 4xx responses)
export type ApiErrorEnvelope =
  paths["/auth/register"]["post"]["responses"][400]["content"]["application/json"];

// ─── Videos (phase-03-videos-frontend) ─────────────────────────────────────────

// Pass-through alias: upstream GET /videos/{id} 200 body (status + metadata).
export type Video =
  paths["/videos/{id}"]["get"]["responses"][200]["content"]["application/json"];

export type VideoStatus = Video["status"];

// ─── Categories (phase-04-channel-management) ─────────────────────────────────

export type Category =
  paths["/categories"]["get"]["responses"][200]["content"]["application/json"][number];

// ─── Channel management (phase-04-channel-management) ─────────────────────────

export type UpdateVideoDto =
  paths["/videos/{id}"]["patch"]["requestBody"]["content"]["application/json"];

export type OwnedVideo =
  paths["/channels/me/videos"]["get"]["responses"][200]["content"]["application/json"][number];

export type UpdateChannelDto =
  paths["/channels/me"]["patch"]["requestBody"]["content"]["application/json"];

export type ChannelProfile =
  paths["/channels/me"]["patch"]["responses"][200]["content"]["application/json"];

export type PublicChannel =
  paths["/channels/{nickname}"]["get"]["responses"][200]["content"]["application/json"];

// ─── Video viewing (phase-05-video-viewing) ────────────────────────────────────

// Pass-through alias: upstream GET /videos/{id}/suggestions 200 body (array of
// suggested-video summaries).
export type VideoSuggestion =
  paths["/videos/{id}/suggestions"]["get"]["responses"][200]["content"]["application/json"][number];

// ─── Social interactions (phase-06-social-interactions) ───────────────────────

export type ReactionType = "like" | "dislike";

export type CreateReactionDto =
  paths["/videos/{id}/reactions"]["post"]["requestBody"]["content"]["application/json"];

// Pass-through alias: upstream GET /videos/{id}/my-reaction 200 body.
export type MyReaction =
  paths["/videos/{id}/my-reaction"]["get"]["responses"][200]["content"]["application/json"];

export type CreateCommentDto =
  paths["/videos/{videoId}/comments"]["post"]["requestBody"]["content"]["application/json"];

// Pass-through alias: upstream comment shape (list item and create response).
export type Comment =
  paths["/videos/{videoId}/comments"]["get"]["responses"][200]["content"]["application/json"][number];

// Pass-through alias: upstream GET /channels/{nickname}/subscription-status 200 body.
export type SubscriptionStatus =
  paths["/channels/{nickname}/subscription-status"]["get"]["responses"][200]["content"]["application/json"];

// Pass-through alias: upstream GET /channels/me/subscriptions 200 body (array
// of followed channels, most recently subscribed first).
export type FollowedChannel =
  paths["/channels/me/subscriptions"]["get"]["responses"][200]["content"]["application/json"][number];
