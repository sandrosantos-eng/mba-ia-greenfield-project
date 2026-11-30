"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Category, Video } from "@/lib/api/contracts";

interface VideoEditFormProps {
  video: Video;
  categories: Category[];
}

/**
 * Metadata-edit form (phase-04-channel-management). Submits through same-origin
 * BFF Route Handlers only — the browser never calls NestJS directly (strict
 * BFF, per `next-frontend-config-base/TD-03`).
 */
export function VideoEditForm({ video, categories }: VideoEditFormProps) {
  const router = useRouter();
  const [title, setTitle] = useState(video.title ?? "");
  const [description, setDescription] = useState(video.description ?? "");
  const [categoryId, setCategoryId] = useState(video.categoryId ?? "");
  const [visibility, setVisibility] = useState(video.visibility);
  const [isSaving, setIsSaving] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [isUploadingThumbnail, setIsUploadingThumbnail] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const thumbnailInputRef = useRef<HTMLInputElement>(null);

  const canPublish = video.status === "ready" && !video.publishedAt;

  async function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSaving(true);
    setError(null);

    const res = await fetch(`/api/videos/${video.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title,
        description,
        ...(categoryId ? { categoryId } : {}),
        visibility,
      }),
    });

    setIsSaving(false);

    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { message?: string } | null;
      setError(body?.message ? String(body.message) : "Falha ao salvar as alterações.");
      return;
    }

    router.refresh();
  }

  async function handlePublish() {
    setIsPublishing(true);
    setError(null);

    const res = await fetch(`/api/videos/${video.id}/publish`, { method: "POST" });

    setIsPublishing(false);

    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { message?: string } | null;
      setError(body?.message ? String(body.message) : "Falha ao publicar o vídeo.");
      return;
    }

    router.refresh();
  }

  async function handleThumbnailChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsUploadingThumbnail(true);
    setError(null);

    const formData = new FormData();
    formData.append("file", file);

    const res = await fetch(`/api/videos/${video.id}/thumbnail`, {
      method: "POST",
      body: formData,
    });

    setIsUploadingThumbnail(false);
    if (thumbnailInputRef.current) thumbnailInputRef.current.value = "";

    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { message?: string } | null;
      setError(body?.message ? String(body.message) : "Falha ao enviar a thumbnail.");
      return;
    }

    router.refresh();
  }

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={handleSave} className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="video-title">Título</Label>
          <Input
            id="video-title"
            value={title}
            maxLength={255}
            onChange={(e) => setTitle(e.target.value)}
            disabled={isSaving}
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="video-description">Descrição</Label>
          <textarea
            id="video-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={isSaving}
            rows={4}
            className="w-full rounded-[var(--radius-1)] border border-border bg-input-background px-4 py-2 text-body-lg text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="video-category">Categoria</Label>
          <select
            id="video-category"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            disabled={isSaving}
            className="h-9 w-full rounded-[var(--radius-1)] border border-border bg-input-background px-4 text-body-lg text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
          >
            <option value="">Sem categoria</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="video-visibility">Visibilidade</Label>
          <select
            id="video-visibility"
            value={visibility}
            onChange={(e) => setVisibility(e.target.value as Video["visibility"])}
            disabled={isSaving}
            className="h-9 w-full rounded-[var(--radius-1)] border border-border bg-input-background px-4 text-body-lg text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
          >
            <option value="public">Público</option>
            <option value="unlisted">Não listado</option>
          </select>
        </div>

        {error && (
          <p role="alert" className="text-body-md text-destructive">
            {error}
          </p>
        )}

        <Button type="submit" disabled={isSaving}>
          {isSaving ? "Salvando..." : "Salvar alterações"}
        </Button>
      </form>

      <div className="flex flex-col gap-2 border-t border-border pt-4">
        <Label htmlFor="video-thumbnail">Thumbnail personalizada</Label>
        <input
          id="video-thumbnail"
          ref={thumbnailInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={isUploadingThumbnail}
          onChange={handleThumbnailChange}
          className="text-body-md text-foreground file:mr-4 file:rounded-[var(--radius-3)] file:border-0 file:bg-secondary file:px-4 file:py-2 file:text-label-md"
        />
        {isUploadingThumbnail && (
          <p className="text-body-md text-foreground">Enviando thumbnail...</p>
        )}
      </div>

      <div className="flex flex-col gap-2 border-t border-border pt-4">
        {video.publishedAt ? (
          <p className="text-body-md text-foreground">
            Publicado em {new Date(video.publishedAt).toLocaleString("pt-BR")}
          </p>
        ) : (
          <Button
            type="button"
            variant="secondary"
            disabled={!canPublish || isPublishing}
            onClick={handlePublish}
          >
            {isPublishing ? "Publicando..." : "Publicar vídeo"}
          </Button>
        )}
        {!video.publishedAt && !canPublish && (
          <p className="text-body-md text-muted-foreground">
            O vídeo precisa estar pronto e ter um título para ser publicado.
          </p>
        )}
      </div>
    </div>
  );
}
