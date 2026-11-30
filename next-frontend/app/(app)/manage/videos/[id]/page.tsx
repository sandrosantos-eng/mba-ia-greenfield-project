import { notFound, redirect } from "next/navigation";

import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { VideoEditForm } from "@/components/videos/video-edit-form";
import { upstream } from "@/lib/api/upstream";
import { getSession } from "@/lib/auth/session";

/**
 * Video metadata-edit page (phase-04-channel-management). Owner-only —
 * ownership itself is enforced upstream (`VideoForbiddenException`); this
 * page only gates on "is logged in" and lets the upstream 403 surface as a
 * generic not-found rather than leaking existence of someone else's video.
 */
export default async function ManageVideoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getSession();
  if (!session.isLoggedIn) {
    redirect("/login");
  }

  const { id } = await params;

  const [{ data: video, error: videoError }, { data: categories }] = await Promise.all([
    upstream.GET("/videos/{id}", { params: { path: { id } } }),
    upstream.GET("/categories", {}),
  ]);

  if (videoError || !video) {
    notFound();
  }

  // Ownership isn't checked on this read-only `GET /videos/:id` (it's
  // anonymous, per phase-03-videos/TD-06); the form's own PATCH/publish/
  // thumbnail calls (made with the viewer's own token) are the real
  // authorization boundary — a non-owner's edits surface a 403 inline.

  return (
    <main className="mx-auto flex w-full max-w-[560px] flex-1 flex-col px-6 py-10">
      <Card className="px-6 py-8">
        <CardHeader>
          <CardTitle>{video.originalFilename}</CardTitle>
        </CardHeader>
        <CardContent>
          <VideoEditForm video={video} categories={categories ?? []} />
        </CardContent>
      </Card>
    </main>
  );
}
