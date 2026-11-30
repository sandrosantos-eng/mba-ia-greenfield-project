"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import type { ReactionType } from "@/lib/api/contracts";

interface VideoReactionsProps {
  videoId: string;
  isLoggedIn: boolean;
  initialLikesCount: number;
  initialDislikesCount: number;
}

/**
 * Like/dislike buttons (phase-06-social-interactions/TD-02). Anonymous
 * visitors see the counts but reacting requires a session (redirects are
 * not forced — the button is simply disabled and links to login).
 */
export function VideoReactions({
  videoId,
  isLoggedIn,
  initialLikesCount,
  initialDislikesCount,
}: VideoReactionsProps) {
  const [likesCount, setLikesCount] = useState(initialLikesCount);
  const [dislikesCount, setDislikesCount] = useState(initialDislikesCount);
  const [myReaction, setMyReaction] = useState<ReactionType | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isLoggedIn) return;

    fetch(`/api/videos/${videoId}/my-reaction`)
      .then((res) => (res.ok ? (res.json() as Promise<{ type: ReactionType | null }>) : null))
      .then((data) => {
        if (data) setMyReaction(data.type);
      })
      .catch(() => {
        // Non-critical — buttons simply stay unhighlighted.
      });
  }, [videoId, isLoggedIn]);

  async function react(type: ReactionType) {
    if (!isLoggedIn || isSubmitting) return;
    setIsSubmitting(true);

    const res = await fetch(`/api/videos/${videoId}/reactions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ type }),
    });

    setIsSubmitting(false);
    if (!res.ok) return;

    const wasSameType = myReaction === type;
    const previous = myReaction;

    if (wasSameType) {
      setMyReaction(null);
    } else {
      setMyReaction(type);
    }

    if (type === "like") {
      setLikesCount((count) => count + (wasSameType ? -1 : 1));
      if (previous === "dislike") setDislikesCount((count) => count - 1);
    } else {
      setDislikesCount((count) => count + (wasSameType ? -1 : 1));
      if (previous === "like") setLikesCount((count) => count - 1);
    }
  }

  return (
    <div className="flex items-center gap-3">
      <Button
        type="button"
        variant={myReaction === "like" ? "default" : "outline"}
        size="sm"
        disabled={!isLoggedIn || isSubmitting}
        aria-pressed={myReaction === "like"}
        onClick={() => react("like")}
      >
        👍 {likesCount}
      </Button>
      <Button
        type="button"
        variant={myReaction === "dislike" ? "default" : "outline"}
        size="sm"
        disabled={!isLoggedIn || isSubmitting}
        aria-pressed={myReaction === "dislike"}
        onClick={() => react("dislike")}
      >
        👎 {dislikesCount}
      </Button>
    </div>
  );
}
