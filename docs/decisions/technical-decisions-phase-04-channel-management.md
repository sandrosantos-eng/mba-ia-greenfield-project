---
scope_type: phase
related_phases: [4]
status: decided
date: 2026-11-13
scope_description: >
  Backend slice of Phase 04 (Gerenciamento de Vídeos e Canal) — categorias de
  vídeo, metadados editáveis do vídeo (título/descrição/categoria/thumbnail),
  visibilidade (public/unlisted), fluxo rascunho→publicação, painel de
  gerenciamento do canal (listagem de vídeos do dono) e página pública do
  canal. Exclui explicitamente o frontend desta fase (sessão futura) e exclui
  contagens de likes/comentários/inscritos (Fase 06 — campos ficam com valor
  fixo 0 / omitidos nesta fase, documentados como deferred).
---

# Technical Decisions — phase-04-channel-management (backend slice)

## Affected Subprojects

- `nestjs-project/` — primary subproject. Novo módulo `categories/`; extensão de `videos/` (migração de colunas, `VideosService`, novos endpoints); extensão de `channels/` (novos endpoints no controller, a criar).
- `next-frontend/` — fora de escopo nesta sessão (frontend da Fase 04 fica para sessão futura, decisão do usuário).

---

## TD-01 — Modelagem de categorias

### Context
O projeto precisa de uma lista fixa de categorias de vídeo (ex.: Música, Jogos, Educação). Não há menção a um painel de administração de categorias no `project-plan.md` — a feature observável é "categorias disponíveis na plataforma", ou seja, uma lista para o usuário escolher ao editar um vídeo.

### Options
- **A) Entidade `Category` (tabela própria) + seed fixo + `GET /categories` público.** Permite FK (`videos.category_id`), integridade referencial, e evolução futura (admin CRUD) sem migração de dados.
- **B) Enum Postgres em `videos.category` (sem tabela própria).** Mais simples, mas qualquer mudança na lista de categorias exige migração de enum (ALTER TYPE), e não há como listar categorias via endpoint sem hardcode duplicado no backend.

### Recommendation
**Opção A.** Entidade própria com seed fixo (10–15 categorias comuns) rodado via `database/seeds/seed.ts` (já existe o arquivo, hoje vazio) ou via migração com `INSERT` — mais simples e testável como migração em si (idempotente, parte do `migrations.integration-spec.ts` existente). `categoryId` em `Video` como FK nullable (`ON DELETE SET NULL` — vídeo não deve ser perdido se a categoria for removida no futuro).

### Decision
Adotado conforme Recommendation. Seed via `INSERT` na própria migração de criação da tabela (sem endpoint de admin nesta fase — fora de escopo).

### Libraries
Nenhuma nova.

---

## TD-02 — Fluxo de rascunho → publicação (campo de estado)

### Context
`Video.status` (enum `draft/processing/ready/failed`) já existe e representa o **pipeline de processamento técnico** (upload → ffmpeg → pronto), não a intenção de publicação do dono do vídeo. O `project-plan.md` pede um fluxo de "rascunho → publicação" distinto: um vídeo pode estar `status=ready` (processado com sucesso) mas ainda não publicado pelo dono (ex.: enquanto edita título/categoria).

### Options
- **A) Novo campo `publishedAt: timestamp | null`.** `null` = rascunho (não publicado); valor setado = publicado. Simples, idiomático, permite ordenar por data de publicação depois (Fase 07 — home/busca).
- **B) Novo enum `publishStatus: draft | published`.** Mais explícito como estado, mas redundante com a informação que `publishedAt` já carrega (presença/ausência de valor), e menos útil para ordenação futura.

### Recommendation
**Opção A** — `publishedAt: Date | null` em `Video`. `POST /videos/:id/publish` seta `publishedAt = now()` (idempotente — publicar um vídeo já publicado não é erro, apenas no-op ou atualiza a data; decisão: no-op, mantém a data original). Pré-condição: `status === READY` (vídeo processado) e `title` preenchido (sem título não publica). Não há endpoint de "despublicar" nesta fase — fora de escopo explícito do `project-plan.md` (pode ser solicitado como tarefa futura).

### Decision
Adotado conforme Recommendation.

### Libraries
Nenhuma nova.

---

## TD-03 — Visibilidade (public/unlisted)

### Context
`project-plan.md`: "público (aparece para todos) ou unlisted (somente via link)". Precisa de um campo de visibilidade que afete a listagem pública do canal (Fase 04) e, futuramente, home/busca (Fase 07) e sugestões (Fase 05) — mas **não** afeta o acesso direto via `GET /videos/:id` (que já é `@Public()` e deve continuar funcionando para unlisted via link direto, per Fase 05 "Vídeos unlisted acessíveis apenas via link direto").

### Options
- **A) Enum `visibility: 'public' | 'unlisted'` em `Video`, default `'public'`.** Filtra listagens (`GET /channels/:nickname` só retorna `visibility=public`); não filtra o acesso direto por id.
- **B) Boolean `isPublic`.** Equivalente semanticamente, mas enum é mais extensível (ex.: `private` no futuro) e mais legível no schema OpenAPI.

### Recommendation
**Opção A.**

### Decision
Adotado conforme Recommendation.

### Libraries
Nenhuma nova.

---

## TD-04 — Upload de thumbnail customizada

### Context
`Video.thumbnailKey` já existe na entidade (coluna já criada na Fase 03, hoje preenchida futuramente pelo worker de processamento — ainda não implementado — ou deixada `null`). A Fase 04 precisa permitir que o dono faça upload de uma thumbnail customizada (imagem), substituindo a gerada automaticamente.

### Options
- **A) `POST /videos/:id/thumbnail` com `multipart/form-data` via `FileInterceptor` (`@nestjs/platform-express` + `multer`), buffer em memória (`memoryStorage`), limite de tamanho (ex.: 5MB), valida `mimetype` (`image/jpeg`/`image/png`/`image/webp`), sobe via um novo `StorageService.putObject()` e atualiza `thumbnailKey`.**
- **B) Reaproveitar o protocolo tus (`UploadController`) também para thumbnails.** Overkill — tus existe para resumabilidade de arquivos grandes (vídeos até 10GB); uma imagem de alguns MB não precisa de upload resumível.

### Recommendation
**Opção A.** Requer adicionar `multer`/`@types/multer` como dependências explícitas (hoje não declaradas, apesar de `@nestjs/platform-express` já estar presente) e um método novo `StorageService.putObject(key, body, contentType)` (hoje só existe `getPresignedGetUrl`).

### Decision
Adotado conforme Recommendation.

### Libraries
- `multer` (dependency) + `@types/multer` (devDependency) — necessários para `FileInterceptor`.

---

## TD-05 — Autorização de edição (ownership)

### Context
`PATCH /videos/:id`, `POST /videos/:id/publish`, `POST /videos/:id/thumbnail`, `PATCH /channels/me` só podem ser executados pelo dono do recurso. O guard JWT global (`JwtAuthGuard`) já popula `req.user` (via `@CurrentUser()`); falta a checagem de ownership em si.

### Options
- **A) Checagem inline no service/controller:** comparar `video.userId === user.sub` (ou `channel.user_id === user.sub`), lançar uma nova `ForbiddenDomainException` (`VIDEO_FORBIDDEN` / 403) se não bater. Simples, sem infraestrutura nova.
- **B) Guard dedicado (`VideoOwnerGuard`) com lookup prévio ao repositório.** Mais "clean" architetonicamente, mas introduz complexidade de DI (guard precisando de repository) desproporcional ao número de rotas (4) desta fase.

### Recommendation
**Opção A** — checagem inline nos services novos (`VideosService`/extensão de `ChannelsService`), reusando o padrão `DomainException` já estabelecido (`common/exceptions/domain.exception.ts`). Mantém unidade (SRP) sem introduzir guard novo para um volume pequeno de rotas; pode ser extraído para um guard dedicado em fase futura se o número de rotas-dono crescer.

### Decision
Adotado conforme Recommendation. Nova exceção `VideoForbiddenException` (403) e `ChannelForbiddenException` (403) — mapeadas pelo `DomainExceptionFilter` existente (nenhuma mudança necessária no filtro, que já é genérico por `httpStatus`/`errorCode`).

### Libraries
Nenhuma nova.
