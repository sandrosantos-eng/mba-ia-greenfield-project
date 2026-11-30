import { http, HttpResponse } from "msw";

import type { ApiErrorEnvelope, Comment, CreateCommentDto } from "@/lib/api/contracts";
import { env } from "@/lib/env";

export const FIXTURE_USER_ID = "user-fixture-id";

let fixtureComments: Comment[] = [];
let commentSeq = 0;

function errorEnvelope(
  statusCode: number,
  error: string,
  message: string
): ApiErrorEnvelope {
  return { statusCode, error, message, code: null };
}

export function resetFixtureComments() {
  fixtureComments = [];
  commentSeq = 0;
}

export const handlers = [
  // GET /videos/:videoId/comments (phase-06-social-interactions)
  http.get(`${env.API_URL}/videos/:videoId/comments`, ({ params }) => {
    return HttpResponse.json<Comment[]>(
      fixtureComments.filter((comment) => comment.videoId === params.videoId)
    );
  }),

  // POST /videos/:videoId/comments (phase-06-social-interactions)
  http.post(`${env.API_URL}/videos/:videoId/comments`, async ({ params, request }) => {
    const { content, parentId } = (await request.json()) as CreateCommentDto;

    if (parentId) {
      const parent = fixtureComments.find((comment) => comment.id === parentId);
      if (!parent) {
        return HttpResponse.json(
          errorEnvelope(404, "COMMENT_NOT_FOUND", "Parent comment not found"),
          { status: 404 }
        );
      }
      if (parent.videoId !== params.videoId) {
        return HttpResponse.json(
          errorEnvelope(
            400,
            "INVALID_COMMENT_PARENT",
            "Parent comment does not belong to this video"
          ),
          { status: 400 }
        );
      }
    }

    const comment: Comment = {
      id: `comment-${++commentSeq}`,
      videoId: params.videoId as string,
      userId: FIXTURE_USER_ID,
      parentId: parentId ?? null,
      content,
      createdAt: new Date().toISOString(),
      likesCount: 0,
      dislikesCount: 0,
    };
    fixtureComments.push(comment);

    return HttpResponse.json<Comment>(comment, { status: 201 });
  }),

  // DELETE /comments/:id (phase-06-social-interactions)
  http.delete(`${env.API_URL}/comments/:id`, ({ params }) => {
    const index = fixtureComments.findIndex((comment) => comment.id === params.id);
    if (index === -1) {
      return HttpResponse.json(
        errorEnvelope(404, "COMMENT_NOT_FOUND", "Comment not found"),
        { status: 404 }
      );
    }
    fixtureComments = fixtureComments.filter(
      (comment) => comment.id !== params.id && comment.parentId !== params.id
    );
    return new HttpResponse(null, { status: 204 });
  }),

  // POST /comments/:id/reactions (phase-06-social-interactions)
  http.post(`${env.API_URL}/comments/:id/reactions`, async ({ params, request }) => {
    const comment = fixtureComments.find((c) => c.id === params.id);
    if (!comment) {
      return HttpResponse.json(
        errorEnvelope(404, "COMMENT_NOT_FOUND", "Comment not found"),
        { status: 404 }
      );
    }
    const { type } = (await request.json()) as { type: "like" | "dislike" };
    if (type === "like") comment.likesCount += 1;
    else comment.dislikesCount += 1;

    return new HttpResponse(null, { status: 204 });
  }),
];
