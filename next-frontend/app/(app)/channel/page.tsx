import { redirect } from "next/navigation";

import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { ChannelEditForm } from "@/components/channels/channel-edit-form";
import { upstream } from "@/lib/api/upstream";
import { getSession } from "@/lib/auth/session";

/**
 * Channel-edit page (phase-04-channel-management).
 */
export default async function ChannelSettingsPage() {
  const session = await getSession();
  if (!session.isLoggedIn) {
    redirect("/login");
  }

  const { data: channel, error } = await upstream.GET("/channels/me", {
    headers: { Authorization: `Bearer ${session.accessToken}` },
  });

  if (error || !channel) {
    redirect("/login");
  }

  return (
    <main className="mx-auto flex w-full max-w-[560px] flex-1 flex-col px-6 py-10">
      <Card className="px-6 py-8">
        <CardHeader>
          <CardTitle>Editar canal</CardTitle>
        </CardHeader>
        <CardContent>
          <ChannelEditForm channel={channel} />
        </CardContent>
      </Card>
    </main>
  );
}
