import Link from "next/link";
import { notFound } from "next/navigation";

import { CommentSection } from "@/components/videos/comment-section";
import { VideoDescription } from "@/components/videos/video-description";
import { VideoReactions } from "@/components/videos/video-reactions";
import { VideoStatusPoller } from "@/components/videos/video-status-poller";
import { VideoSuggestions } from "@/components/videos/video-suggestions";
import type { Comment, Video, VideoSuggestion } from "@/lib/api/contracts";
import { getSession } from "@/lib/auth/session";
import { upstream } from "@/lib/api/upstream";

/**
 * Full video-viewing page (phase-05-video-viewing) — player + info panel +
 * sidebar suggestions. Anonymous — mirrors the upstream's `@Public()` access
 * (per phase-03-videos/TD-06); unlisted videos resolve the same as public
 * ones here since direct-link access never filters by visibility.
 */
export default async function VideoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await getSession();

  const [videoResult, suggestionsResult, commentsResult] = await Promise.all([
    upstream.GET("/videos/{id}", { params: { path: { id } } }),
    upstream.GET("/videos/{id}/suggestions", { params: { path: { id } } }),
    upstream.GET("/videos/{videoId}/comments", { params: { path: { videoId: id } } }),
  ]);

  if (videoResult.error || !videoResult.data) {
    notFound();
  }

  const video = videoResult.data as Video;
  const suggestions = (suggestionsResult.data ?? []) as VideoSuggestion[];
  const comments = (commentsResult.data ?? []) as Comment[];

  return (
    <main className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col gap-8 px-6 py-10 lg:flex-row">
      <div className="flex flex-1 flex-col gap-4">
        <VideoStatusPoller videoId={id} initialVideo={video} />

        <h1 className="text-heading-md text-foreground">
          {video.title ?? video.originalFilename}
        </h1>

        <div className="flex items-center justify-between">
          {video.channel ? (
            <Link
              href={`/channels/${video.channel.nickname}`}
              className="text-link underline"
            >
              {video.channel.name}
            </Link>
          ) : (
            <span />
          )}
          <span className="text-body-sm text-muted-foreground">
            {video.viewsCount} visualizações
          </span>
        </div>

        <VideoReactions
          videoId={id}
          isLoggedIn={session.isLoggedIn}
          initialLikesCount={video.likesCount}
          initialDislikesCount={video.dislikesCount}
        />

        <VideoDescription description={video.description} />

        <CommentSection
          videoId={id}
          initialComments={comments}
          isLoggedIn={session.isLoggedIn}
          currentUserId={session.isLoggedIn ? session.userId : null}
        />
      </div>

      <aside className="flex w-full flex-col gap-4 lg:w-[320px]">
        <h2 className="text-heading-sm text-foreground">Sugestões</h2>
        <VideoSuggestions suggestions={suggestions} />
      </aside>
    </main>
  );
}
