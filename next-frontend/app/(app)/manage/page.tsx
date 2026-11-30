import Link from "next/link";
import { redirect } from "next/navigation";

import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import type { OwnedVideo } from "@/lib/api/contracts";
import { upstream } from "@/lib/api/upstream";
import { getSession } from "@/lib/auth/session";

const STATUS_LABELS: Record<OwnedVideo["status"], string> = {
  draft: "Rascunho",
  processing: "Processando",
  ready: "Pronto",
  failed: "Falhou",
};

/**
 * Management panel (phase-04-channel-management) — lists every video owned
 * by the authenticated user regardless of status/visibility/publish state,
 * per `GET /channels/me/videos`'s contract.
 */
export default async function ManageVideosPage() {
  const session = await getSession();
  if (!session.isLoggedIn) {
    redirect("/login");
  }

  const { data: videos, error } = await upstream.GET("/channels/me/videos", {
    headers: { Authorization: `Bearer ${session.accessToken}` },
  });

  return (
    <main className="mx-auto flex w-full max-w-[720px] flex-1 flex-col gap-6 px-6 py-10">
      <div className="flex items-center justify-between">
        <h1 className="text-heading-lg text-foreground">Meus vídeos</h1>
        <div className="flex gap-3">
          <Button asChild variant="outline" size="sm">
            <Link href="/channel">Editar canal</Link>
          </Button>
          <Button asChild size="sm">
            <Link href="/upload">Enviar vídeo</Link>
          </Button>
        </div>
      </div>

      {error && (
        <p role="alert" className="text-body-md text-destructive">
          Não foi possível carregar seus vídeos.
        </p>
      )}

      {!error && videos && videos.length === 0 && (
        <p className="text-body-md text-foreground">
          Você ainda não enviou nenhum vídeo.
        </p>
      )}

      {!error &&
        videos?.map((video) => (
          <Card key={video.id} className="px-5 py-4">
            <CardHeader className="flex flex-row items-center justify-between gap-4">
              <CardTitle className="text-body-lg">
                {video.title ?? "(sem título)"}
              </CardTitle>
              <span className="text-label-sm text-muted-foreground">
                {STATUS_LABELS[video.status as OwnedVideo["status"]] ?? video.status}
                {video.publishedAt ? " · publicado" : " · não publicado"}
              </span>
            </CardHeader>
            <CardContent>
              <Button asChild variant="outline" size="sm">
                <Link href={`/manage/videos/${video.id}`}>Editar</Link>
              </Button>
            </CardContent>
          </Card>
        ))}
    </main>
  );
}
