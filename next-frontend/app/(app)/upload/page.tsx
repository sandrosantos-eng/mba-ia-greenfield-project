import { redirect } from "next/navigation";

import { UploadForm } from "@/components/videos/upload-form";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { getSession } from "@/lib/auth/session";

/**
 * Deliberately minimal (phase-03-videos-frontend/TD-05) — proves the
 * upload→processing→playback round trip; Phase 04/05 own the richer
 * video-management UI.
 */
export default async function UploadPage() {
  const session = await getSession();
  if (!session.isLoggedIn) {
    redirect("/login");
  }

  return (
    <main className="flex flex-1 items-center justify-center bg-background px-6 py-10">
      <Card className="w-full max-w-[560px] px-6 py-8">
        <CardHeader>
          <CardTitle>Enviar vídeo</CardTitle>
        </CardHeader>
        <CardContent>
          <UploadForm />
        </CardContent>
      </Card>
    </main>
  );
}
