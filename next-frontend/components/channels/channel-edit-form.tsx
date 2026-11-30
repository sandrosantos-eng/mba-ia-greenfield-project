"use client";

import { useState } from "react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ChannelProfile } from "@/lib/api/contracts";

interface ChannelEditFormProps {
  channel: ChannelProfile;
}

/**
 * Channel-edit form (phase-04-channel-management). Submits through the
 * same-origin `PATCH /api/channels/me` BFF route only.
 */
export function ChannelEditForm({ channel }: ChannelEditFormProps) {
  const [name, setName] = useState(channel.name);
  const [nickname, setNickname] = useState(channel.nickname);
  const [description, setDescription] = useState(channel.description ?? "");
  const [currentNickname, setCurrentNickname] = useState(channel.nickname);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSaving(true);
    setError(null);
    setSuccess(false);

    const res = await fetch("/api/channels/me", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, nickname, description }),
    });

    setIsSaving(false);

    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { message?: string } | null;
      setError(
        body?.message
          ? String(body.message)
          : "Falha ao salvar as alterações do canal."
      );
      return;
    }

    const updated = (await res.json()) as ChannelProfile;
    setCurrentNickname(updated.nickname);
    setSuccess(true);
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="channel-name">Nome do canal</Label>
        <Input
          id="channel-name"
          value={name}
          maxLength={50}
          onChange={(e) => setName(e.target.value)}
          disabled={isSaving}
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="channel-nickname">Nickname</Label>
        <Input
          id="channel-nickname"
          value={nickname}
          maxLength={50}
          pattern="[a-z0-9_]+"
          onChange={(e) => setNickname(e.target.value)}
          disabled={isSaving}
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="channel-description">Descrição</Label>
        <textarea
          id="channel-description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          disabled={isSaving}
          rows={4}
          className="w-full rounded-[var(--radius-1)] border border-border bg-input-background px-4 py-2 text-body-lg text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
        />
      </div>

      {error && (
        <p role="alert" className="text-body-md text-destructive">
          {error}
        </p>
      )}

      {success && (
        <p className="text-body-md text-foreground">
          Canal atualizado.{" "}
          <Link href={`/channels/${currentNickname}`} className="text-link underline">
            Ver página pública
          </Link>
        </p>
      )}

      <Button type="submit" disabled={isSaving}>
        {isSaving ? "Salvando..." : "Salvar alterações"}
      </Button>
    </form>
  );
}
