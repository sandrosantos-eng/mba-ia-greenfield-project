"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";

interface SubscribeButtonProps {
  nickname: string;
  isLoggedIn: boolean;
  initialSubscribersCount: number;
}

/**
 * Subscribe/unsubscribe toggle (phase-06-social-interactions/TD-05). Both
 * operations are idempotent upstream, so the button simply reflects local
 * optimistic state after each successful call.
 */
export function SubscribeButton({
  nickname,
  isLoggedIn,
  initialSubscribersCount,
}: SubscribeButtonProps) {
  const [subscribersCount, setSubscribersCount] = useState(initialSubscribersCount);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isLoggedIn) return;

    fetch(`/api/channels/${nickname}/subscription-status`)
      .then((res) => (res.ok ? (res.json() as Promise<{ subscribed: boolean }>) : null))
      .then((data) => {
        if (data) setIsSubscribed(data.subscribed);
      })
      .catch(() => {
        // Non-critical — button simply stays in the "subscribe" state.
      });
  }, [nickname, isLoggedIn]);

  async function toggle() {
    if (!isLoggedIn || isSubmitting) return;
    setIsSubmitting(true);

    const res = await fetch(`/api/channels/${nickname}/subscribe`, {
      method: isSubscribed ? "DELETE" : "POST",
    });

    setIsSubmitting(false);
    if (!res.ok) return;

    setIsSubscribed((current) => !current);
    setSubscribersCount((count) => count + (isSubscribed ? -1 : 1));
  }

  if (!isLoggedIn) {
    return (
      <span className="text-body-sm text-muted-foreground">
        {subscribersCount} inscritos
      </span>
    );
  }

  return (
    <div className="flex items-center gap-3">
      <Button
        type="button"
        variant={isSubscribed ? "outline" : "default"}
        size="sm"
        disabled={isSubmitting}
        onClick={toggle}
      >
        {isSubscribed ? "Inscrito" : "Inscrever-se"}
      </Button>
      <span className="text-body-sm text-muted-foreground">
        {subscribersCount} inscritos
      </span>
    </div>
  );
}
