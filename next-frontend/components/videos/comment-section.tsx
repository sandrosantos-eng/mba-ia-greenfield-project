"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import type { Comment } from "@/lib/api/contracts";

interface CommentSectionProps {
  videoId: string;
  initialComments: Comment[];
  isLoggedIn: boolean;
  currentUserId: string | null;
}

interface CommentNode extends Comment {
  replies: Comment[];
}

/**
 * Comments + replies + reactions (phase-06-social-interactions/TD-04). The
 * upstream returns a flat, `created_at`-ordered list with a nullable
 * `parentId`; this component groups it into a 2-level tree (comment + its
 * direct replies) for rendering — deeper nesting is technically allowed
 * upstream but intentionally not rendered here.
 */
export function CommentSection({
  videoId,
  initialComments,
  isLoggedIn,
  currentUserId,
}: CommentSectionProps) {
  const [comments, setComments] = useState<Comment[]>(initialComments);
  const [newComment, setNewComment] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const tree: CommentNode[] = comments
    .filter((comment) => comment.parentId === null)
    .map((comment) => ({
      ...comment,
      replies: comments.filter((reply) => reply.parentId === comment.id),
    }));

  async function refresh() {
    const res = await fetch(`/api/videos/${videoId}/comments`);
    if (res.ok) {
      setComments((await res.json()) as Comment[]);
    }
  }

  async function submitComment(content: string, parentId: string | null) {
    if (!content.trim() || isSubmitting) return;
    setIsSubmitting(true);
    setError(null);

    const res = await fetch(`/api/videos/${videoId}/comments`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(
        parentId ? { content, parentId } : { content }
      ),
    });

    setIsSubmitting(false);

    if (!res.ok) {
      setError("Não foi possível publicar o comentário.");
      return;
    }

    if (parentId) {
      setReplyTo(null);
      setReplyText("");
    } else {
      setNewComment("");
    }
    await refresh();
  }

  async function deleteComment(id: string) {
    const res = await fetch(`/api/comments/${id}`, { method: "DELETE" });
    if (res.ok) await refresh();
  }

  async function react(id: string, type: "like" | "dislike") {
    if (!isLoggedIn) return;
    const res = await fetch(`/api/comments/${id}/reactions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ type }),
    });
    if (res.ok) await refresh();
  }

  function renderComment(comment: Comment, isReply: boolean) {
    const canDelete = isLoggedIn && currentUserId === comment.userId;
    return (
      <div
        key={comment.id}
        className={isReply ? "ml-8 flex flex-col gap-1" : "flex flex-col gap-1"}
      >
        <p className="text-body-md text-foreground">{comment.content}</p>
        <div className="flex items-center gap-3 text-label-sm text-muted-foreground">
          <button
            type="button"
            disabled={!isLoggedIn}
            onClick={() => react(comment.id, "like")}
            className="disabled:opacity-50"
          >
            👍 {comment.likesCount}
          </button>
          <button
            type="button"
            disabled={!isLoggedIn}
            onClick={() => react(comment.id, "dislike")}
            className="disabled:opacity-50"
          >
            👎 {comment.dislikesCount}
          </button>
          {!isReply && isLoggedIn && (
            <button
              type="button"
              onClick={() =>
                setReplyTo(replyTo === comment.id ? null : comment.id)
              }
            >
              Responder
            </button>
          )}
          {canDelete && (
            <button type="button" onClick={() => deleteComment(comment.id)}>
              Excluir
            </button>
          )}
        </div>

        {!isReply && replyTo === comment.id && (
          <div className="mt-2 flex flex-col gap-2">
            <textarea
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              rows={2}
              placeholder="Escreva uma resposta…"
              className="w-full rounded-[var(--radius-1)] border border-border bg-input-background px-4 py-2 text-body-md text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
            <Button
              type="button"
              size="sm"
              disabled={isSubmitting}
              onClick={() => submitComment(replyText, comment.id)}
            >
              Responder
            </Button>
          </div>
        )}
      </div>
    );
  }

  return (
    <section className="flex flex-col gap-6">
      <h2 className="text-heading-sm text-foreground">
        Comentários ({comments.length})
      </h2>

      {isLoggedIn ? (
        <div className="flex flex-col gap-2">
          <textarea
            value={newComment}
            onChange={(e) => setNewComment(e.target.value)}
            rows={3}
            placeholder="Escreva um comentário…"
            className="w-full rounded-[var(--radius-1)] border border-border bg-input-background px-4 py-2 text-body-md text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          <Button
            type="button"
            size="sm"
            disabled={isSubmitting}
            onClick={() => submitComment(newComment, null)}
          >
            Comentar
          </Button>
        </div>
      ) : (
        <p className="text-body-sm text-muted-foreground">
          Faça login para comentar.
        </p>
      )}

      {error && (
        <p role="alert" className="text-body-sm text-destructive">
          {error}
        </p>
      )}

      {tree.length === 0 && (
        <p className="text-body-md text-muted-foreground">
          Nenhum comentário ainda.
        </p>
      )}

      <div className="flex flex-col gap-6">
        {tree.map((comment) => (
          <div key={comment.id} className="flex flex-col gap-3">
            {renderComment(comment, false)}
            {comment.replies.map((reply) => renderComment(reply, true))}
          </div>
        ))}
      </div>
    </section>
  );
}
