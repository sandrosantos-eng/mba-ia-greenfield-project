# Phase 06 — Interações Sociais — Context

## Scope

**Capabilities:**
- Like/dislike em vídeos (toggle, autenticado).
- Like/dislike em comentários (toggle, autenticado).
- Comentários em vídeos + respostas aninhadas (autenticado para criar/excluir; leitura pública).
- Inscrição em canais (seguir/deixar de seguir, autenticado).
- Área de canais seguidos (`GET /channels/me/subscriptions`).
- Contagem de inscritos na página do canal (`subscribersCount`, público).
- Interface completa (botões de reação, seção de comentários, botão de inscrever-se).

**Out of scope:**
- Edição de comentários.
- Notificações de novos vídeos/comentários.
- Paginação de comentários/sugestões (lista completa nesta fase — volume baixo).
- Bloqueio de auto-inscrição.

**Deliverables:**
- Migração `CreateSocialInteractions` (comments, video_reactions, comment_reactions, subscriptions).
- `POST/DELETE /videos/:id/reactions`, `GET /videos/:id/my-reaction`; `GET /videos/:id` ganha `likesCount`/`dislikesCount`.
- `POST /videos/:id/comments`, `GET /videos/:id/comments`, `DELETE /comments/:id`.
- `POST/DELETE /comments/:id/reactions`; cada comentário listado ganha `likesCount`/`dislikesCount`.
- `POST/DELETE /channels/:nickname/subscribe`, `GET /channels/:nickname/subscription-status`, `GET /channels/me/subscriptions`; `GET /channels/:nickname` ganha `subscribersCount`.
- Frontend: botões de reação na página de vídeo, seção de comentários com respostas, botão de inscrição no canal, página `/subscriptions`.

**Affected subprojects:** `nestjs-project/` e `next-frontend/`.

**Neighbors:**
- Depende de Fase 02 (auth) e Fase 05 (página de vídeo, onde os botões/comentários são renderizados).
- Fase 07 (home/busca) é sucessora.

---

## Decisions Index

| TD | Topic | Decision |
|----|-------|----------|
| TD-01 | Modelagem de likes/dislikes | Duas tabelas FK dedicadas (`video_reactions`, `comment_reactions`) |
| TD-02 | Toggle de reação | `POST` idempotente único (sem `DELETE` dedicado) |
| TD-03 | Estado autenticado em rota pública | Endpoints dedicados (`/my-reaction`, `/subscription-status`), sem alterar o guard global |
| TD-04 | Comentários aninhados | `parent_id` auto-FK, lista plana, frontend agrupa em 2 níveis |
| TD-05 | Inscrição em canais | Tabela dedicada, endpoints idempotentes, `subscribersCount` público |
| TD-06 | Reuso de lógica de reação | Duplicação deliberada (dois serviços pequenos) |

## Inherited Conventions

- `DomainException` + filtro genérico; novas exceções: `CommentNotFoundException`, `CommentForbiddenException`, `InvalidCommentParentException`.
- `@Public()` explícito; novas rotas autenticadas seguem o padrão `@CurrentUser()`.
- Swagger: `schema` com `required` explícito em todo 200 de sucesso.
- Migrações manuais cobertas por `migrations.integration-spec.ts`.
- Sem relação ORM cross-module desnecessária — FKs a nível de banco, resolvidas via busca adicional quando preciso.

## Testing Requirements

| Artifact | Layer |
|----------|-------|
| Migração | `migrations.integration-spec.ts` |
| `VideoReactionsService`/`CommentReactionsService` | unit |
| `CommentsService`/`SubscriptionsService` | unit |
| Todas as rotas novas | e2e |
| Componentes de frontend novos | wiring/integration |
