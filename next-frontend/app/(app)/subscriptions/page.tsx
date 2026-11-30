import Link from "next/link";
import { redirect } from "next/navigation";

import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { upstream } from "@/lib/api/upstream";
import { getSession } from "@/lib/auth/session";

/**
 * Followed-channels page (phase-06-social-interactions/SI-06.8) — quick
 * access to channels the authenticated user has subscribed to, ordered
 * most-recently-subscribed first (per `GET /channels/me/subscriptions`).
 */
export default async function SubscriptionsPage() {
  const session = await getSession();
  if (!session.isLoggedIn) {
    redirect("/login");
  }

  const { data: channels, error } = await upstream.GET("/channels/me/subscriptions", {
    headers: { Authorization: `Bearer ${session.accessToken}` },
  });

  return (
    <main className="mx-auto flex w-full max-w-[720px] flex-1 flex-col gap-6 px-6 py-10">
      <h1 className="text-heading-lg text-foreground">Canais inscritos</h1>

      {error && (
        <p role="alert" className="text-body-md text-destructive">
          Não foi possível carregar seus canais inscritos.
        </p>
      )}

      {!error && channels && channels.length === 0 && (
        <p className="text-body-md text-foreground">
          Você ainda não se inscreveu em nenhum canal.
        </p>
      )}

      {!error &&
        channels?.map((channel) => (
          <Card key={channel.id} className="px-5 py-4">
            <CardHeader>
              <CardTitle className="text-body-lg">
                <Link href={`/channels/${channel.nickname}`}>{channel.name}</Link>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-label-sm text-muted-foreground">@{channel.nickname}</p>
            </CardContent>
          </Card>
        ))}
    </main>
  );
}
