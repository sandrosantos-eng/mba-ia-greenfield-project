# Phase 06 — Interações Sociais

Ver `context.md` e `../../decisions/technical-decisions-phase-06-social-interactions.md`.

## Scope Implementation (SIs)

### SI-06.1 — Migração `CreateSocialInteractions`
Tabelas `comments`, `video_reactions`, `comment_reactions`, `subscriptions` com FKs `ON DELETE CASCADE` e `unique` constraints conforme TD-01/04/05.

### SI-06.2 — `VideoReactionsService` + rotas em `VideosController`
`POST/DELETE /videos/:id/reactions`, `GET /videos/:id/my-reaction`; `GET /videos/:id` ganha `likesCount`/`dislikesCount`.

### SI-06.3 — Módulo `comments/`
`CommentsService` (criar, listar por vídeo, remover owner-only), `CommentsController` (`POST/GET /videos/:id/comments`, `DELETE /comments/:id`).

### SI-06.4 — `CommentReactionsService` + rotas em `CommentsController`
`POST/DELETE /comments/:id/reactions`; cada comentário listado ganha `likesCount`/`dislikesCount`.

### SI-06.5 — Módulo `subscriptions/` + rotas em `ChannelsController`
`SubscriptionsService`, `POST/DELETE /channels/:nickname/subscribe`, `GET /channels/:nickname/subscription-status`, `GET /channels/me/subscriptions`; `GET /channels/:nickname` ganha `subscribersCount`.

### SI-06.6 — Export/sync OpenAPI

### SI-06.7 — Frontend: reações + comentários na página de vídeo
`VideoReactions` (botões like/dislike), `CommentSection` (lista + form + respostas), integrados em `app/videos/[id]/page.tsx`.

### SI-06.8 — Frontend: inscrição em canal + página de canais seguidos
Botão de inscrição em `app/channels/[nickname]/page.tsx`; nova página `app/(app)/subscriptions/page.tsx`.

## Definition of Done

- [x] Suíte completa (unit + integration + e2e) passa, backend e frontend.
- [x] `tsc --noEmit` limpo nos dois subprojetos.
- [x] `npm run lint` sem erros novos.
- [x] `openapi.json` sincronizado e consumido pelo frontend.
