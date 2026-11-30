---
scope_type: phase
related_phases: [6]
status: decided
date: 2026-11-21
scope_description: >
  Fase 06 (Interações Sociais) — likes/dislikes em vídeos e comentários,
  comentários com respostas aninhadas, inscrição em canais, área de canais
  seguidos, contagem de inscritos. Backend e frontend na mesma sessão.
---

# Technical Decisions — phase-06-social-interactions

## Affected Subprojects

- `nestjs-project/` — novos módulos `comments/` e `subscriptions/`; `videos/` e `channels/` ganham sub-recursos (reações, inscrição).
- `next-frontend/` — seção de comentários, botões de like/dislike, botão de inscrição, página de canais seguidos.

---

## TD-01 — Modelagem de likes/dislikes

### Context
Precisamos de reações em dois alvos (vídeo e comentário), cada usuário podendo ter no máximo uma reação por alvo, podendo trocar entre like/dislike ou remover.

### Options
- **A) Duas tabelas dedicadas** `video_reactions(user_id, video_id, type)` e `comment_reactions(user_id, comment_id, type)`, cada uma com `unique(user_id, target_id)`.
- **B) Uma tabela polimórfica** `reactions(user_id, target_type, target_id, type)`. Mais "genérica", mas sem FK real (target_id não aponta para uma tabela específica), perdendo integridade referencial — mesmo trade-off já rejeitado na Fase 04/05 para `categoryId`/canal (preferimos FK real a polimorfismo).

### Recommendation
**Opção A** — FK real com `ON DELETE CASCADE` em ambas, consistente com a decisão de preferir integridade referencial a genericidade.

### Decision
Adotado conforme Recommendation.

### Libraries
Nenhuma nova.

---

## TD-02 — Toggle de reação (API)

### Context
UX esperado (padrão YouTube): clicar em "like" quando já há like remove a reação; clicar em "like" quando há dislike troca para like.

### Decision
`POST /videos/:id/reactions { type: 'like' | 'dislike' }` faz upsert: se já existe uma reação do mesmo tipo para aquele usuário+vídeo, remove (toggle off); caso contrário, insere/atualiza para o novo tipo. Idempotente e sem endpoint `DELETE` separado (simplifica o client — um único botão chama sempre `POST` com o tipo clicado). Mesma lógica para `POST /comments/:id/reactions`.
Contagens (`likesCount`/`dislikesCount`) são computadas via `COUNT(*) GROUP BY type`, expostas publicamente em `GET /videos/:id` e em cada comentário listado — sem necessidade de colunas desnormalizadas nesta fase (volume baixo, sem indicação de problema de performance).

---

## TD-03 — Estado "minha reação" / "estou inscrito" (dados autenticados em rota pública)

### Context
`GET /videos/:id` e `GET /channels/:nickname` são `@Public()` (Fase 03/04). Para renderizar o botão de like já destacado (ou "Inscrito" já marcado) no primeiro load, o frontend precisa saber se o usuário autenticado específico já reagiu/está inscrito — mas isso é dado por-usuário, não cabe numa rota pública sem autenticação.

### Options
- **A) Modificar o `JwtAuthGuard`** para, em rotas `@Public()`, tentar decodificar o token Bearer *se presente* (sem lançar erro se ausente/inválido) e popular `request.user` — "autenticação opcional". Rotas públicas continuam funcionando sem token; quando há token válido, ganham acesso a `@CurrentUser()`.
- **B) Endpoints dedicados autenticados** (`GET /videos/:id/my-reaction`, `GET /channels/:nickname/subscription-status`), round-trip extra mas zero mudança em código compartilhado (guard global).

### Recommendation
**Opção B** — menor raio de impacto (o `JwtAuthGuard` é usado por toda a aplicação; qualquer bug ali afeta todas as rotas). O custo de uma chamada extra client-side é aceitável nesta fase.

### Decision
Adotado conforme Recommendation.

### Libraries
Nenhuma nova.

---

## TD-04 — Comentários com respostas aninhadas

### Context
"Comentários com respostas (comentários aninhados)."

### Decision
Tabela `comments(id, video_id, user_id, parent_id NULLABLE, content, created_at, updated_at)`, `parent_id` auto-referência com `ON DELETE CASCADE` (apagar um comentário apaga suas respostas). Apenas um nível de aninhamento é exigido pelo escopo ("respostas a comentários", sem "respostas de respostas" mencionado) — a modelagem permite N níveis tecnicamente, mas a Fase 06 do frontend só renderiza 2 níveis (comentário + respostas diretas), igual ao padrão do YouTube. `GET /videos/:id/comments` retorna lista plana ordenada por `created_at ASC`; o frontend agrupa por `parentId` para montar a árvore de exibição.
Exclusão é owner-only (`DELETE /comments/:id`), sem edição nesta fase (não pedida pelo `project-plan.md`).

---

## TD-05 — Inscrição em canais

### Context
"Inscrição em canais (seguir/deixar de seguir)", "Área de canais seguidos", "Contagem de inscritos".

### Decision
Tabela `subscriptions(id, subscriber_user_id, channel_id, created_at)`, `unique(subscriber_user_id, channel_id)`, FKs `ON DELETE CASCADE`. `POST /channels/:nickname/subscribe` e `DELETE /channels/:nickname/subscribe` (idempotentes — no-op se já no estado desejado). `GET /channels/me/subscriptions` lista canais seguidos (mais recente primeiro) — fonte de dados da "área de canais seguidos". `subscribersCount` exposto publicamente em `GET /channels/:nickname`. Auto-inscrição (usuário no próprio canal) não é bloqueada nesta fase — simplificação aceita, sem indicação de abuso real a mitigar agora.

---

## TD-06 — Reuso de lógica entre reações de vídeo e de comentário

### Context
A lógica de toggle de reação (TD-02) é idêntica para vídeos e comentários, mudando apenas a entidade/FK alvo.

### Decision
Duplicação deliberada: dois serviços pequenos e independentes (`VideoReactionsService`, `CommentReactionsService`) em vez de uma abstração genérica prematura — mesmo princípio já aplicado na Fase 04 (preferir simplicidade a generalização sem necessidade comprovada). Reavaliar se um terceiro tipo de reação surgir em fase futura.
