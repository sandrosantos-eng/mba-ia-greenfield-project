import Link from "next/link";
import { notFound } from "next/navigation";

import { SubscribeButton } from "@/components/channels/subscribe-button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { getSession } from "@/lib/auth/session";
import { upstream } from "@/lib/api/upstream";

/**
 * Public channel page (phase-04-channel-management). Anonymous — mirrors
 * the upstream `GET /channels/:nickname`'s `@Public()` access.
 */
export default async function PublicChannelPage({
  params,
}: {
  params: Promise<{ nickname: string }>;
}) {
  const { nickname } = await params;
  const session = await getSession();

  const { data: channel, error } = await upstream.GET("/channels/{nickname}", {
    params: { path: { nickname } },
  });

  if (error || !channel) {
    notFound();
  }

  return (
    <main className="mx-auto flex w-full max-w-[720px] flex-1 flex-col gap-6 px-6 py-10">
      <div>
        <h1 className="text-heading-lg text-foreground">{channel.name}</h1>
        <p className="text-body-md text-muted-foreground">@{channel.nickname}</p>
        {channel.description && (
          <p className="mt-2 text-body-md text-foreground">{channel.description}</p>
        )}
        <div className="mt-3">
          <SubscribeButton
            nickname={channel.nickname}
            isLoggedIn={session.isLoggedIn}
            initialSubscribersCount={channel.subscribersCount}
          />
        </div>
      </div>

      {channel.videos.length === 0 && (
        <p className="text-body-md text-foreground">
          Este canal ainda não publicou nenhum vídeo.
        </p>
      )}

      {channel.videos.map((video) => (
        <Card key={video.id} className="px-5 py-4">
          <CardHeader>
            <CardTitle className="text-body-lg">
              <Link href={`/videos/${video.id}`}>{video.title ?? "(sem título)"}</Link>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-label-sm text-muted-foreground">
              Publicado em{" "}
              {video.publishedAt
                ? new Date(video.publishedAt).toLocaleDateString("pt-BR")
                : ""}
            </p>
          </CardContent>
        </Card>
      ))}
    </main>
  );
}
