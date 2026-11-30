"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";

const COLLAPSED_LENGTH = 180;

interface VideoDescriptionProps {
  description: string | null;
}

/**
 * Expand/collapse description (phase-05-video-viewing/context.md). Pure
 * client-side state — no fetching involved.
 */
export function VideoDescription({ description }: VideoDescriptionProps) {
  const [expanded, setExpanded] = useState(false);

  if (!description) return null;

  const isLong = description.length > COLLAPSED_LENGTH;
  const shown =
    expanded || !isLong ? description : `${description.slice(0, COLLAPSED_LENGTH)}…`;

  return (
    <div className="flex flex-col gap-2">
      <p className="whitespace-pre-wrap text-body-sm text-foreground">{shown}</p>
      {isLong && (
        <Button
          type="button"
          variant="ghost"
          className="w-fit px-0 text-body-sm"
          onClick={() => setExpanded((prev) => !prev)}
        >
          {expanded ? "Mostrar menos" : "Mostrar mais"}
        </Button>
      )}
    </div>
  );
}
