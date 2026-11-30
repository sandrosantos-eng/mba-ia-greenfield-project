---
kind: phase
name: phase-03-videos
sources_mtime:
  docs/project-plan.md: "2026-11-09T18:22:13"
  docs/decisions/technical-decisions-phase-03-videos.md: "2026-11-09T19:08:55"
  docs/decisions/technical-decisions-openapi-docs-nestjs.md: "2026-11-09T18:22:13"
  docs/phases/phase-01-configuracao-base/context.md: "2026-11-09T18:22:13"
  docs/phases/phase-02-auth/context.md: "2026-11-09T18:22:13"
  docs/phases/phase-02-auth-frontend/context.md: "2026-11-09T18:22:13"
  .claude/skills/testing-guide-nestjs-project/SKILL.md: "2026-11-09T18:22:13"
  docs/phases/phase-03-videos/library-refs.md: "2026-11-09T19:22:29"
---

# phase-03-videos — Context

## Scope

**Phase name:** Fase 03 — Upload e Processamento de Vídeos

**Capabilities** (literal, `docs/project-plan.md`):

- Serviço de armazenamento de arquivos (vídeos e thumbnails)
- Serviço de processamento em segundo plano (filas)
- Upload de vídeos com suporte a arquivos de até 10GB sem impacto na performance
- Pré-cadastro automático do vídeo como rascunho ao iniciar o upload
- Processamento automático do vídeo após upload (extração de duração e metadados)
- Geração automática de thumbnail a partir de um frame do vídeo
- URL única por vídeo, sem conflito com outros vídeos
- Reprodução via streaming (sem necessidade de download completo)
- Download do vídeo pelo usuário

**Out of scope:** _Not specified._

**Deliverables:** upload de até 10GB funcional, processamento automático do vídeo, streaming funcionando, URLs únicas geradas.

**Affected subprojects:** `nestjs-project/` (backend-only — `next-frontend/` não está em escopo nesta fase).

**Deferred subprojects:** _None._

**Sequencing notes:** Depende de: Fase 01, Fase 02

**Neighbors (for boundary detection only):**

- **Phase 02:** Fase 02 — Cadastro, Login e Gerenciamento de Conta (Depende de: Fase 01)
- **Phase 04:** Fase 04 — Gerenciamento de Vídeos e Canal (Depende de: Fase 02, Fase 03)

## Decisions Index

| Ref | Source | Scope | Topic | Status | Decision | Libraries |
|-----|--------|-------|-------|--------|----------|-----------|
| phase-03-videos/TD-01 | phase | Backend | Protocolo de Upload de Arquivos Grandes (até 10GB) | decided | Option A (tus) | @tus/server, @tus/s3-store |
| phase-03-videos/TD-02 | phase | Backend | Biblioteca de Fila / Processamento em Background | decided | Option B (pg-boss) | pg-boss |
| phase-03-videos/TD-03 | phase | Backend | Pipeline de Processamento de Vídeo (FFmpeg) | decided | Option A (fluent-ffmpeg) | fluent-ffmpeg |
| phase-03-videos/TD-04 | phase | Backend | Cliente/SDK de Storage (S3-compatible / MinIO) | decided | Option A (@aws-sdk/client-s3) | @aws-sdk/client-s3, @aws-sdk/s3-request-presigner |
| phase-03-videos/TD-05 | phase | Backend | Estratégia de Identificador Único / URL do Vídeo | decided | Option A (UUID v4) | — |
| phase-03-videos/TD-06 | phase | Backend | Estratégia de Entrega — Streaming de Reprodução e Download | decided | Option A (Presigned URLs) | — |
| phase-03-videos/TD-07 | phase | Repo-wide | Modelo de Execução do Worker de Processamento | decided | Option A (processo Nest separado, mesmo codebase) | — |
| phase-03-videos/TD-08 | phase | Backend | Ciclo de Status do Vídeo e Tratamento de Falha no Processamento | decided | Option A (status enum + retry da fila) | — |

_Source files:_

- phase-03-videos — `docs/decisions/technical-decisions-phase-03-videos.md` (scope_type: phase)

## Capability Coverage

| Capability (from project-plan.md) | Covered by |
|-----------------------------------|------------|
| Serviço de armazenamento de arquivos (vídeos e thumbnails) | phase-03-videos/TD-04 |
| Serviço de processamento em segundo plano (filas) | phase-03-videos/TD-02, phase-03-videos/TD-07 |
| Upload de vídeos com suporte a arquivos de até 10GB sem impacto na performance | phase-03-videos/TD-01 |
| Pré-cadastro automático do vídeo como rascunho ao iniciar o upload | phase-03-videos/TD-08 |
| Processamento automático do vídeo após upload (extração de duração e metadados) | phase-03-videos/TD-03, phase-03-videos/TD-08 |
| Geração automática de thumbnail a partir de um frame do vídeo | phase-03-videos/TD-03 |
| URL única por vídeo, sem conflito com outros vídeos | phase-03-videos/TD-05 |
| Reprodução via streaming (sem necessidade de download completo) | phase-03-videos/TD-06 |
| Download do vídeo pelo usuário | phase-03-videos/TD-06 |

## Decisions Detail

### phase-03-videos/TD-01

**Decision:** Option A (tus)
**Recommendation:** **Option A (tus)** — é o único approach que entrega resumabilidade de verdade (requisito explícito dos "Pontos de Atenção") sem empurrar toda a complexidade de multipart S3 manual para um frontend que ainda nem existe; `@tus/s3-store` já integra nativamente com storage S3-compatible (MinIO), então a API não precisa proxyar os bytes do arquivo — o tus-server grava direto no bucket.
**Libraries:** @tus/server, @tus/s3-store

### phase-03-videos/TD-02

**Decision:** Option B (pg-boss)
**Recommendation:** **Option B (pg-boss)** — o volume de jobs desta fase (um job de processamento por vídeo enviado) não justifica introduzir Redis como nova dependência de infra só para a fila; manter tudo em Postgres reduz o número de serviços no Compose (e nos testes de integração, que já usam o Postgres do projeto) sem perda prática de requisitos funcionais.
**Libraries:** pg-boss

### phase-03-videos/TD-03

**Decision:** Option A (fluent-ffmpeg)
**Recommendation:** **Option A (fluent-ffmpeg)** — cobre as duas capacidades (metadata + thumbnail) com uma API testada e concisa, evitando reimplementar parsing de `ffprobe`; o binário `ffmpeg` precisa ser adicionado à imagem do worker independente da opção escolhida, então essa dependência de infra não é um argumento a favor da Option B.
**Libraries:** fluent-ffmpeg

### phase-03-videos/TD-04

**Decision:** Option A (@aws-sdk/client-s3)
**Recommendation:** **Option A (@aws-sdk/client-s3)** — mantém um único client S3-compatible reaproveitado tanto pela API (streaming/download/URLs assinadas) quanto pelo `@tus/s3-store` da TD-01, e não acopla o projeto ao MinIO especificamente — relevante já que o "Object Storage" é tratado no `project-plan.md` como S3/MinIO intercambiáveis.
**Libraries:** @aws-sdk/client-s3, @aws-sdk/s3-request-presigner

### phase-03-videos/TD-05

**Decision:** Option A (UUID v4)
**Recommendation:** **Option A (UUID v4)** — atende o requisito de unicidade sem dependências extras (nativo via `crypto.randomUUID()`), e a vantagem de ordenação do UUID v7 não é exigida por nenhuma capacidade desta fase; se a ordenação por data vier a importar em fases futuras (ex.: Fase 07 — home/busca), isso é resolvido pelo campo `created_at` da entidade, não pelo ID.
**Libraries:** —

### phase-03-videos/TD-06

**Decision:** Option A (Presigned URLs)
**Recommendation:** **Option A (Presigned URLs)** — mantém a API fora do caminho crítico de I/O de vídeo (consistente com a decisão de upload da TD-01, que também tira o arquivo da API), e o suporte nativo a `Range` requests do storage S3-compatible atende tanto streaming com seek quanto download completo sem código de proxy adicional; controles de visibilidade (ex. "unlisted") ficam resolvidos na geração da URL assinada (a API decide se assina ou nega antes de redirecionar), sem precisar proxyar bytes.
**Libraries:** —

### phase-03-videos/TD-07

**Decision:** Option A (processo Nest separado, mesmo codebase)
**Recommendation:** **Option A (processo Nest separado, mesmo codebase)** — evita duplicar o modelo de dados e as migrations entre dois subprojetos, que é exatamente o tipo de divergência que o `CLAUDE.md` do projeto pede para não introduzir; o custo de ter `ffmpeg` numa imagem a mais no Compose é aceitável e resolvido com um Dockerfile multi-stage dedicado ao worker.
**Libraries:** —

### phase-03-videos/TD-08

**Decision:** Option A (status enum + retry da fila)
**Recommendation:** **Option A (status enum na entidade + retry da fila)** — cobre exatamente o que a Fase 03 pede (rascunho → processando → pronto/erro, visível na entidade) sem introduzir uma tabela de auditoria para a qual não há capacidade definida; o retry e o esgotamento de tentativas antes de marcar `failed` ficam delegados ao mecanismo da fila escolhida na TD-02, evitando reimplementar backoff/retry na camada de domínio.
**Libraries:** —

## Inherited Decisions Detail

### openapi-docs-nestjs/TD-01

**Recommendation:** **Option A (`@nestjs/swagger`)** — é a única opção que preserva as decisões anteriores (`class-validator` em TD-06 de phase-02-auth) sem re-platform; o CLI plugin com `classValidatorShim: true` aproveita os decoradores `class-validator` existentes para inferir schemas, mantendo o boilerplate baixo. Nestia tem mérito técnico real mas o custo de migração do stack de validação inviabiliza-a sem uma decisão upstream de supersede de TD-06. Manual authoring é descartado.
**Libraries:** @nestjs/swagger

### openapi-docs-nestjs/TD-02

**Recommendation:** **Option C (Ambos)** — o custo marginal sobre Option A é apenas um npm script (~15 linhas) e o benefício é uma fundação correta para futura integração FE (codegen offline) sem perder a UI interativa que dev/QA usam. Option B sozinho pune a experiência de desenvolvimento em dev/local; Option A sozinho compromete o pipeline de codegen futuro. Combinar é dominante.
**Libraries:** —

### openapi-docs-nestjs/TD-03

**Recommendation:** **Option B (Apenas em dev/staging)** — alinha com a postura defensiva já estabelecida em phase 02 e não compromete consumidores legítimos (o `openapi.json` commitado em TD-02 cumpre o papel de "spec consultável fora da UI"). Re-abrir como Option A ou C é trivial no futuro se um caso de uso de API pública aparecer.
**Libraries:** —

### phase-01-configuracao-base/TD-01

**Recommendation:** Option A (@nestjs/config) — Official, core-team-maintained, guaranteed NestJS 11 compatibility. The `registerAs()` factory pattern solves the TypeORM CLI sharing problem: the factory function can be imported as a plain function by `data-source.ts` while also serving as a DI injection token inside NestJS. Building a custom module recreates solved functionality; third-party packages carry maintenance risk.
**Libraries:** `@nestjs/config@^4.x`

### phase-01-configuracao-base/TD-02

**Recommendation:** Option A (Joi) — First-class integration with `@nestjs/config` via `validationSchema`, requiring zero custom wiring. Handles string-to-number coercion natively. Using a different tool for env validation vs. request validation is reasonable — env config is validated once at startup, DTOs are validated per-request. Zod is elegant but adds a third validation paradigm to the project.
**Libraries:** `joi@^17.x`

### phase-01-configuracao-base/TD-03

**Recommendation:** Option B (Namespaced/grouped with registerAs) — The project roadmap explicitly calls for auth, email, and storage in upcoming phases. Namespaced configs provide clear file boundaries per domain, typed injection via `ConfigType<typeof databaseConfig>`, and natural scalability. The `registerAs()` factory is dual-purpose: DI token inside NestJS and plain importable function for `data-source.ts`. Initial files for Phase 01: `src/config/database.config.ts`, `src/config/app.config.ts`.
**Libraries:** —

### phase-01-configuracao-base/TD-04

**Recommendation:** Option A (Shared registerAs factory) — Natural outcome of choosing `@nestjs/config` with `registerAs`. The factory is already callable by design. `data-source.ts` imports it, calls `dotenv.config()`, then calls the factory. Zero duplication, minimal code, no extra abstraction.
**Libraries:** `dotenv` (transitive via `@nestjs/config`)

### phase-02-auth/TD-01

**Recommendation:** Argon2id — For a greenfield project in 2026, Argon2id is the OWASP-recommended choice. The native build dependency is a one-time Docker setup cost. The project has no legacy constraints favoring bcrypt. OWASP minimum: 19MiB memory, 2 iterations.
**Libraries:** `argon2@^0.41.x`

### phase-02-auth/TD-02

**Recommendation:** Option A (@nestjs/passport) — The project plan includes only email/password auth for now, but the plugin architecture costs little and future phases may add social login. Aligns with official NestJS docs, making onboarding and maintenance easier.
**Libraries:** `@nestjs/jwt@^11.0.0`

### phase-02-auth/TD-03

**Recommendation:** Option A (Refresh Token Rotation) — Provides the strongest security model with automatic theft detection. The DB write overhead is acceptable for a video platform (auth refresh is infrequent vs. video operations). PostgreSQL is already in the stack, so no new infrastructure needed. Race conditions can be mitigated with a short grace period for the old token.
**Libraries:** —

### phase-02-auth/TD-04

**Recommendation:** Option B (Random Opaque Tokens in DB) — Revocability is important: when a user requests a new password reset, previous tokens should be invalidated. The DB table is trivial to implement, and the tokens table can also serve future needs (e.g., API keys). Keeps email tokens decoupled from the JWT auth system.
**Libraries:** —

### phase-02-auth/TD-05

**Recommendation:** Option A (@nestjs-modules/mailer) — Best NestJS integration with minimal boilerplate. Supports SMTP (matching the architecture diagram), works with MailHog/Mailpit for local development without external dependencies, and scales to any SMTP provider in production. Template engine support (Handlebars) simplifies email formatting. No vendor lock-in.
**Libraries:** `@nestjs-modules/mailer@^2.x`, `handlebars@^4.x`

### phase-02-auth/TD-06

**Recommendation:** Option A (class-validator + class-transformer) — This is a backend-only project (no shared schemas with frontend), so Zod's single-source-of-truth advantage is less impactful. class-validator is the documented NestJS approach, and the project already uses decorators extensively (TypeORM entities, NestJS DI). Fewer integration surprises with NestJS 11.
**Libraries:** `class-validator@^0.14.x`, `class-transformer@^0.5.x`

### phase-02-auth/TD-07

**Recommendation:** Option A (Custom Domain Exception Filter) — Provides machine-readable error codes that the Next.js frontend can switch on, without the overhead of RFC 9457's URI-based type system. The project is single-consumer (first-party frontend), so a simple `{ statusCode, error, message }` format with domain codes balances clarity and simplicity. The custom filter cost is low — two small files.
**Libraries:** —

### phase-02-auth/TD-08

**Recommendation:** Option A (@nestjs/throttler) — Native NestJS integration is decisive: the guard system allows scoping rate limiting to `AuthModule` only via module-level `APP_GUARD`, with `@SkipThrottle()` for exemptions. The project is single-instance with no distributed requirements, so in-memory storage is sufficient. Using express-rate-limit would bypass NestJS's DI and guard lifecycle for no clear benefit.
**Libraries:** `@nestjs/throttler@^6.x`

### phase-02-auth/TD-09

**Recommendation:** Option B (Opaque) — Since DB lookup is mandatory (TD-03), JWT signature adds no security value. Opaque tokens are shorter, leak no data, and are simpler to generate.
**Libraries:** `@nestjs/jwt@^11.0.0`

### phase-02-auth/TD-10

**Recommendation:** Option A — The platform is a video sharing service with URL-based channel handles. A strict `[a-z0-9_]` allowlist is the simplest and most portable choice: no extra dependencies, no edge cases around hyphen positioning, and the `user_<random>` fallback provides a valid handle even for extreme email prefixes. Hyphens can always be added in a future iteration if user feedback justifies it.
**Libraries:** —

## Inherited Conventions

_No inherited conventions._

## Inherited Deferred Capabilities

| Capability | Status | Origin phase | Rationale |
|-----------|--------|--------------|-----------|
| Telas de cadastro, login, confirmação de conta e recuperação de senha | deferred | phase-01-configuracao-base | `next-frontend/` is not initialized in this phase; UI surfaces start in a later phase. |
| Telas de cadastro, login, confirmação de conta e recuperação de senha | deferred | phase-02-auth | `next-frontend/` is not initialized in this phase; UI surfaces start in a later phase. |
| "Confirmação de conta via e-mail com link de ativação" | deferred | phase-02-auth-frontend | deferred_to_next_phase — UI landing screen de-scoped 2026-05-14; FE confirmation flow (TD-07) picked up by a future phase. BE side unchanged in `phase-02-auth`. |
| "Logout" | deferred | phase-02-auth-frontend | deferred_to_next_phase — logout button lives inside authenticated chrome (typically Phase 04). Phase 02 still implements POST `/api/auth/logout` (BFF route handler + `session.destroy()`) so the contract is ready when the chrome lands. |
| "Recuperação de senha (destination screen / set-new-password)" | deferred | phase-02-auth-frontend | deferred_to_next_phase — `/forgot-password` ships this phase sending the e-mail; the reset-password destination screen is absent from Figma → link destination remains a 404 until a later phase delivers the screen via `/screen-inventory` extension run. Documented as a known gap. |
| "Telas de cadastro, login, confirmação de conta e recuperação de senha" | deferred | phase-02-auth-frontend | a tela de confirmação da conta não será implementada nesta fase corrente, será adiada — the umbrella bullet's full coverage requires the confirmação and reset-password destination screens; both are deferred per Non-UI rows above. The 3 ship-this-phase telas (signup, login, forgot-password) are inventoried and covered by their own verbs; the umbrella bullet itself is deferred to the phase that lands the missing screens. |

## Non-UI / Deferred Capabilities

_None._

## Testing Requirements

### nestjs-project

| Artifact type | Required layers |
|---|---|
| Entity (`*.entity.ts`) | Integration: constraints, defaults, `select: false` |
| Service with branching + DB | Unit: branch logic (mock repo) + Integration: DB contract |
| Service with DB only (no branching) | Integration: DB contract |
| Service with configured lib (queue, cache) | Unit: real lib with test config |
| Service with side-effect dep (storage, FFmpeg) | Integration: real capture service / local adapter |
| Module with configured imports | Unit: compilation test |
| Controller | E2E only — do NOT write unit tests |
| DTO | E2E: one validation wiring test per endpoint |
| Guard | E2E + Unit if complex internal logic |
| Strategy (Passport) | E2E via guard |
| Pipe | Unit |
| Interceptor | Unit and/or E2E |
| Exception Filter | Unit + E2E |
| Middleware | E2E |
