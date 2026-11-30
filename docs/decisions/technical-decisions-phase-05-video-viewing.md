---
scope_type: phase
related_phases: [5]
status: decided
date: 2026-11-21
scope_description: >
  Fase 05 (Página de Visualização do Vídeo) — player com controles nativos,
  contagem de visualizações, descrição expansível, sugestões por categoria na
  sidebar, acesso anônimo e a vídeos unlisted via link direto, botão de
  download (já existe desde a Fase 03). Backend e frontend na mesma sessão.
---

# Technical Decisions — phase-05-video-viewing

## Affected Subprojects

- `nestjs-project/` — extensão de `videos.controller.ts`/`VideosService` (contagem de views, endpoint de sugestões, info de canal na resposta); migração de coluna `viewsCount`.
- `next-frontend/` — página de visualização completa (`app/videos/[id]/page.tsx`), sidebar de sugestões, descrição expansível.

---

## TD-01 — Contagem de visualizações

### Context
`project-plan.md`: "Contagem de visualizações". Não há menção a deduplicação por usuário/sessão nesta fase (ao contrário de likes, cujo abuso é citado explicitamente em "Pontos de Atenção"). Precisamos decidir **onde** incrementar: `GET /videos/:id` é chamado repetidamente pelo `VideoStatusPoller` (a cada 2s, phase-03-videos-frontend/TD-03) enquanto o vídeo está processando — incrementar ali contaria dezenas de "views" por carregamento de página.

### Options
- **A) Incrementar em `GET /videos/:id/stream`** (cada vez que o player pede a URL presignada para tocar). Natural — só conta quando o usuário efetivamente inicia a reprodução; não é re-chamado por polling.
- **B) Incrementar em `GET /videos/:id`.** Simples, mas conflita com o polling existente (contaria views falsas durante o processamento) e contaria mesmo sem o usuário assistir.
- **C) Endpoint dedicado `POST /videos/:id/view`, chamado pelo player no evento `onPlay`.** Mais preciso (reage a interação real do usuário), mas exige nova rota e lógica client-side extra para uma diferença de precisão pequena nesta fase.

### Recommendation
**Opção A.** Incrementa via `UPDATE ... SET "viewsCount" = "viewsCount" + 1` atômico (query builder `.increment()`, evita race condition de leitura+escrita) dentro do handler de `stream` já existente — sem rota nova. Deduplicação por usuário/sessão fica fora de escopo (não pedida pelo `project-plan.md` para esta fase; mesma simplificação aceita para likes só é tratada na Fase 06).

### Decision
Adotado conforme Recommendation.

### Libraries
Nenhuma nova.

---

## TD-02 — Sugestões por categoria

### Context
"Sugestões de vídeos da mesma categoria na sidebar." Precisa de uma query que retorne vídeos relacionados ao vídeo atual, respeitando visibilidade (não vazar unlisted/draft nas sugestões — mesma regra de "listagem" já aplicada em `GET /channels/:nickname`, phase-04-channel-management/TD-03).

### Options
- **A) Novo endpoint `GET /videos/:id/suggestions`** — busca vídeos com `categoryId` igual ao do vídeo atual, `visibility=public`, `publishedAt IS NOT NULL`, excluindo o próprio id, ordenados por `publishedAt DESC`, limitados (ex.: 10). Fallback: se o vídeo atual não tem categoria (`categoryId IS NULL`) ou não há resultados suficientes, completa com os vídeos públicos publicados mais recentes (qualquer categoria).
- **B) Embutir a lista de sugestões dentro da resposta de `GET /videos/:id`.** Acopla uma responsabilidade de "listagem" a um endpoint de "detalhe", dificultando cache/paginação futura (Fase 07 reaproveitará lógica de listagem parecida na home).

### Recommendation
**Opção A** — endpoint próprio, público (`@Public()`), reaproveita o padrão de `ChannelsController.getPublicChannel` (filtro `visibility=public AND publishedAt IS NOT NULL`).

### Decision
Adotado conforme Recommendation.

### Libraries
Nenhuma nova.

---

## TD-03 — Info do canal na resposta do vídeo

### Context
A página de visualização precisa exibir o nome do canal (com link para a página pública) junto ao vídeo. `GET /videos/:id` hoje retorna só o vídeo; não há join com `Channel`.

### Options
- **A) Estender `VideoStatusResponse` com um objeto `channel: { id, name, nickname }`**, resolvido via uma busca adicional por `Channel.user_id = video.userId` dentro do mesmo handler (volume baixo, sem necessidade de `@ManyToOne` na entidade `Video` — mantém a mesma decisão da Fase 04 de não criar relação ORM entre `Video` e outras entidades, só FK a nível de banco onde já existe).
- **B) Adicionar `@ManyToOne(() => Channel)` em `Video`.** Introduz acoplamento de entidade cross-module (`videos` → `channels`) e relação ORM que o `video.entity.integration-spec.ts` isolado (`createTestDataSource([Video])`) não tem como suportar sem incluir `Channel` no seu DataSource — mesmo trade-off já resolvido na Fase 04 para `categoryId` (decisão: sem relação ORM).

### Recommendation
**Opção A.**

### Decision
Adotado conforme Recommendation.

### Libraries
Nenhuma nova.

---

## TD-04 — Player e download

### Context
`project-plan.md`: "Player de vídeo com controles: play/pause, volume e barra de progresso" e "Botão de download do vídeo".

### Decision
Sem decisão nova — já implementado na Fase 03 (`components/videos/video-player.tsx` usa `<video controls>` nativo, que já cobre play/pause/volume/progresso; botão de download já aponta para `/api/videos/:id/download`). Esta fase só integra o player existente ao novo layout completo da página.

---

## TD-05 — Acesso anônimo e vídeos unlisted

### Context
"Acesso anônimo à visualização de vídeos" e "Vídeos unlisted acessíveis apenas via link direto (sem aparecer em listagens)".

### Decision
Sem decisão nova — `GET /videos/:id`, `/stream` e `/download` já são `@Public()` e não filtram por `visibility` (phase-03-videos/TD-06: acesso direto por id sempre funciona, independente de visibilidade). A regra de "não aparecer em listagens" já é aplicada onde listagens existem hoje (`GET /channels/:nickname` filtra `visibility=public`) e esta fase estende a mesma regra às sugestões (TD-02). Não há home/busca ainda (Fase 07) — quando existir, deverá seguir o mesmo filtro.
