# StreamTube — Plataforma de Compartilhamento de Vídeos

Projeto da disciplina **Desenvolvimento de Aplicações de IA** do MBA de Engenharia de Software com IA da [Full Cycle](https://fullcycle.com.br).

Este é um projeto greenfield desenvolvido para demonstrar como construir uma aplicação do zero utilizando IA de forma adequada no processo de desenvolvimento.

## Professor

<a href="https://github.com/argentinaluiz">
    <img src="https://avatars.githubusercontent.com/u/4926329?v=4?s=100" width="100px;" alt=""/>
    <br />
    <sub>
        <b>Luiz Carlos</b>
    </sub>
</a>

---

## Quadro Branco

- [Quadro Branco](./whiteboard.png)

---

## 🎨 Design System (Figma)

- [FC Tube.fig](./FC%20Tube.fig) — arquivo-fonte do **design system** do projeto no Figma.
- [FC Tube sem padrão.fig](./FC%20Tube%20sem%20padrao.fig) — arquivo-fonte puro, sem tokens, cores, tipografia e espaçamento.

Contém os fundamentos visuais do StreamTube — tokens (cores, tipografia, espaçamento, raios), componentes e as telas da plataforma. É a referência de design para a implementação do frontend: os componentes em `next-frontend/components/ui` (shadcn) e os tokens em `next-frontend/app/globals.css` derivam deste arquivo. Abra-o no Figma (`Arquivo → Importar`) para consultar especificações e estados visuais.

---

## 📋 Pré-requisitos

- Docker e Docker Compose
- Node.js v25+ (para rodar os testes E2E do Playwright no host)
- npm

## 🏗️ Arquitetura

O projeto é um monorepo baseado em containers Docker. Cada subprojeto sobe sua própria stack via `docker compose`.

- **Frontend** (Next.js 16, App Router + React Server Components) — interface da plataforma. Segue o **modelo BFF**: o navegador nunca chama a API NestJS diretamente; todo tráfego passa por Route Handlers same-origin em `app/api/**`, que fazem proxy server-side para a API.
- **API** (NestJS 11) — regras de negócio, autenticação (JWT + refresh token rotation), envio de e-mails e acesso ao banco.
- **Database** (PostgreSQL 17) — usuários, canais e tokens de autenticação.
- **Email Service** (Mailpit) — captura os e-mails transacionais (confirmação de conta e recuperação de senha) em uma UI local.
- **Video Worker** (FFmpeg) — processo Nest separado (`video-worker`) que consome os jobs de processamento de vídeo (Fase 03).
- **Object Storage** (S3/MinIO) — arquivos de vídeo e thumbnails (Fase 03).
- **Message Queue** (pg-boss) — fila de processamento de vídeos, sobre o PostgreSQL existente (Fase 03).

O diagrama de arquitetura completo (C4) está em `docs/diagrams/software-arch.mermaid`.

## 🚀 Como rodar

Os dois subprojetos têm stacks Docker **separadas**. Suba primeiro o backend, rode as migrations e depois o frontend.

### 1. Backend (NestJS + PostgreSQL + Mailpit)

```bash
cd nestjs-project

# Sobe API, banco e Mailpit
docker compose up -d

# Instala dependências (apenas na primeira vez)
docker compose exec nestjs-api npm install

# Cria o schema do banco (obrigatório — synchronize está desabilitado)
docker compose exec nestjs-api npm run migration:run

# Sobe o servidor de desenvolvimento em watch mode
docker compose exec -d nestjs-api npm run start:dev
```

Serviços disponíveis:

| Serviço | URL / Porta |
|---------|-------------|
| API NestJS | http://localhost:3000 |
| PostgreSQL | `localhost:5432` (db/user/senha: `streamtube`) |
| Mailpit (UI de e-mails) | http://localhost:8025 |
| Swagger (opcional) | http://localhost:3000/api/docs — habilite com `SWAGGER_ENABLED=true` |

### 2. Frontend (Next.js)

```bash
cd next-frontend

# Garanta que o .env.local existe (veja .env.example)
# API_URL aponta para o backend; SESSION_PASSWORD protege a sessão (iron-session)

docker compose up -d
docker compose exec next-frontend npm install        # apenas na primeira vez
docker compose exec -d next-frontend npm run dev
```

A aplicação ficará disponível em **http://localhost:3001**.

> As stacks são separadas, então o frontend acessa o backend via `host.docker.internal:3000` (configurado em `next-frontend/.env.local` e no `extra_hosts` do compose).

## 🧪 Testes

### Backend (Jest)

```bash
cd nestjs-project
docker compose exec nestjs-api npm test               # unitários + integração
docker compose exec nestjs-api npm run test:e2e       # end-to-end (HTTP via supertest)
docker compose exec nestjs-api npm run test:cov       # cobertura
```

Sufixos: `*.spec.ts` (unitário), `*.integration-spec.ts` (integração com banco real), `*.e2e-spec.ts` (end-to-end). Testes de integração/e2e rodam com `--runInBand`.

### Frontend (Vitest + Playwright)

```bash
cd next-frontend
docker compose exec next-frontend npm test            # unitários + integração (Vitest + MSW)
npx playwright test                                   # end-to-end (no host, com dev server em MSW_ENABLED=true)
```

Sufixos: `*.test.ts(x)` (unitário), `*.integration.test.ts(x)` (Route Handlers com MSW), `*.e2e-spec.ts` (Playwright). MSW intercepta as chamadas à API NestJS — os testes nunca batem no backend real.

## ✅ Funcionalidades implementadas

As **Fases 01 a 06** estão concluídas (backend + frontend). Resta a **Fase 07 — Página Inicial, Busca e Finalização** (grade da home, filtro por categoria, busca, paginação e deploy), ainda em planejamento — por isso a rota `/` ainda exibe a tela padrão do Next.js.

### Autenticação (Fase 02)

Fluxo completo de **cadastro → confirmação por e-mail → login → recuperação de senha**, com canal criado automaticamente para cada usuário (a partir do prefixo do e-mail).

Endpoints da API (`nestjs-project`):

| Método & Rota | Descrição |
|---------------|-----------|
| `POST /auth/register` | Cadastro de usuário (cria usuário + canal) |
| `GET /auth/confirm-email?token=` | Confirmação de conta via link do e-mail |
| `POST /auth/resend-confirmation` | Reenvio do e-mail de confirmação |
| `POST /auth/login` | Login (retorna access + refresh token) |
| `POST /auth/refresh` | Rotação de refresh token (com family + grace period) |
| `POST /auth/logout` | Revoga os refresh tokens da sessão |
| `POST /auth/forgot-password` | Solicita e-mail de recuperação de senha |
| `POST /auth/reset-password` | Redefine a senha via token |
| `GET /auth/me` | Dados do usuário autenticado (protegido por JWT) |

Telas e Route Handlers BFF (`next-frontend`):

- `/(auth)/signup`, `/(auth)/login`, `/(auth)/forgot-password` — formulários com React Hook Form + Zod e validação inline.
- `app/api/auth/{signup,login,logout,forgot-password}` — proxy same-origin para a API.

Segurança: senhas com **Argon2**, **JWT** com `JwtAuthGuard` global (opt-out via `@Public()`), **rotação de refresh token** com detecção de reuso, **rate limiting** (`ThrottlerGuard`) nos endpoints de auth, e sessão no navegador via **iron-session** (cookies HTTP-only).

### Upload e Processamento de Vídeos (Fase 03)

Upload resumível de vídeos via protocolo **tus**, com pré-cadastro como rascunho, enfileiramento assíncrono para extração de metadados/thumbnail via **FFmpeg**, e acesso de leitura (status, stream, download) liberado para **usuários anônimos**.

Endpoints da API (`nestjs-project`):

| Método & Rota | Descrição |
|---------------|-----------|
| `POST/PATCH/HEAD /videos/upload` | Upload resumível (protocolo tus, via `@tus/server` + `@tus/s3-store`) — cria o `Video` como `draft` e enfileira `process-video` ao concluir |
| `GET /videos/:id` | Status do vídeo (`draft`/`processing`/`ready`/`failed`), metadados e tamanho — acesso anônimo |
| `GET /videos/:id/stream` | Redireciona (302) para URL assinada de streaming — acesso anônimo |
| `GET /videos/:id/download` | Redireciona (302) para URL assinada de download — acesso anônimo |

Arquitetura: `StorageModule` (MinIO via `@aws-sdk/client-s3`, URLs assinadas com expiração configurável) + `QueueModule` (fila `pg-boss` sobre o PostgreSQL existente) + `VideoProcessingWorker`, rodando em um **processo Nest separado** (`video-worker`, imagem própria com FFmpeg instalado) que consome o job `process-video`: extrai duração via `ffprobe`, gera thumbnail via `.screenshots()`, sobe o resultado ao bucket e atualiza o status do vídeo (`processing` → `ready`/`failed`).

Telas e Route Handlers BFF (`next-frontend`): `/(app)/upload` (upload resumível com retomada via `tus-js-client`) e `/(app)/manage/videos/[id]` (acompanhamento do processamento por *polling*).

### Gerenciamento de Vídeos e Canal (Fase 04)

Painel do criador para editar metadados, publicar vídeos, trocar a thumbnail gerada e manter o próprio canal.

Endpoints da API (`nestjs-project`):

| Método & Rota | Descrição |
|---------------|-----------|
| `GET /categories` | Categorias disponíveis (seed do banco) |
| `PATCH /videos/:id` | Edição de título, descrição e categoria (dono apenas) |
| `POST /videos/:id/publish` | Publica o vídeo processado, tornando-o visível publicamente |
| `POST /videos/:id/thumbnail` | Substituição manual da thumbnail gerada pelo worker |
| `GET /channels/me` | Canal do usuário autenticado |
| `PATCH /channels/me` | Edição do canal (nome de exibição, descrição) |
| `GET /channels/me/videos` | Vídeos do próprio canal, incluindo rascunhos |
| `GET /channels/:nickname` | Página pública do canal (vídeos publicados) |

Telas e Route Handlers BFF (`next-frontend`): `/(app)/manage` (lista "Meus vídeos"), `/(app)/manage/videos/[id]` (edição/publicação), `/(app)/channel` (edição do canal) e `/channels/[nickname]` (canal público).

### Página de Visualização do Vídeo (Fase 05)

Página de exibição com player nativo, descrição expansível, contagem de visualizações e sidebar de sugestões — tudo acessível **anonimamente**.

A contagem de visualizações é incrementada de forma **atômica** a cada requisição de stream (`increment`, sem read-then-write), o que elimina a corrida entre reproduções simultâneas.

| Método & Rota | Descrição |
|---------------|-----------|
| `GET /videos/:id/suggestions` | Vídeos sugeridos (mesma categoria, com fallback para os mais recentes) — acesso anônimo |

Telas e Route Handlers BFF (`next-frontend`): `/videos/[id]` (player, metadados, sugestões e interações sociais).

### Interações Sociais (Fase 06)

Comentários com respostas, reações em vídeos e comentários e inscrição em canais — as três exigem autenticação; a **leitura** de comentários e o estado público do canal seguem anônimos.

| Método & Rota | Descrição |
|---------------|-----------|
| `GET /videos/:videoId/comments` | Lista plana ordenada por data; respostas trazem `parentId` — acesso anônimo |
| `POST /videos/:videoId/comments` | Cria comentário, ou resposta quando `parentId` é informado |
| `DELETE /comments/:id` | Remove o comentário (e as respostas, em cascata) — dono apenas |
| `POST /videos/:id/reactions` | Toggle idempotente de like/dislike em vídeo (204) |
| `GET /videos/:id/my-reaction` | Reação do usuário autenticado no vídeo |
| `POST /comments/:id/reactions` | Toggle idempotente de like/dislike em comentário (204) |
| `POST /channels/:nickname/subscribe` | Inscrição no canal |
| `DELETE /channels/:nickname/subscribe` | Cancelamento da inscrição |
| `GET /channels/:nickname/subscription-status` | Estado da inscrição do usuário no canal |
| `GET /channels/me/subscriptions` | Canais inscritos pelo usuário autenticado |

Telas e Route Handlers BFF (`next-frontend`): seção de comentários e reações em `/videos/[id]` e `/(app)/subscriptions` (canais inscritos).

### Interface e sessão

O navegador **nunca** chama a API NestJS diretamente: todo tráfego passa por Route Handlers same-origin em `app/api/**`, que fazem o proxy server-side (`env.API_URL`, server-only). Os tokens ficam em cookies HTTP-only selados com **iron-session** — o browser só conhece o estado da sessão.

Rotas protegidas (`/(app)/*`) redirecionam para `/login` quando não há sessão autenticada.

## 🛠️ Estrutura do Projeto

```
green-field-ia-project/
├── docs/
│   ├── project-plan.md                  # Planejamento geral do projeto
│   ├── phases/                          # Planos e implementação por fase
│   │   ├── phase-01-configuracao-base/
│   │   ├── phase-02-auth/               # Auth (backend)
│   │   ├── phase-02-auth-frontend/      # Auth (frontend)
│   │   ├── phase-03-videos/             # Upload e processamento de vídeos (backend)
│   │   ├── phase-03-videos-frontend/    # Upload e telas de vídeo (frontend)
│   │   ├── phase-04-channel-management/
│   │   ├── phase-05-video-viewing/
│   │   └── phase-06-social-interactions/
│   ├── decisions/                       # Decisões técnicas (TDs) por fase
│   └── diagrams/
│       └── software-arch.mermaid        # Diagrama de arquitetura (C4)
├── nestjs-project/                      # Backend API (NestJS 11)
│   ├── src/
│   │   ├── auth/                        # Cadastro, login, JWT, refresh, reset de senha
│   │   ├── users/                       # Entidade e serviço de usuários
│   │   ├── channels/                    # Canal 1:1 por usuário (nickname do e-mail) e inscrições
│   │   ├── categories/                  # Categorias de vídeo (seed)
│   │   ├── videos/                      # Upload (tus), status/stream/download, worker de processamento
│   │   ├── comments/                    # Comentários e respostas
│   │   ├── reactions/                   # Reações em vídeos e comentários
│   │   ├── storage/                     # StorageModule (MinIO/S3, URLs assinadas)
│   │   ├── queue/                       # QueueModule (pg-boss)
│   │   ├── worker/                      # Entry point do processo video-worker
│   │   ├── mail/                        # Envio de e-mails (templates Handlebars)
│   │   ├── common/                      # Filtros, pipes e exceptions de domínio
│   │   ├── config/                      # Configs namespaced (Joi)
│   │   └── database/                    # data-source, migrations e seeds
│   ├── test/                            # Testes e2e
│   ├── compose.yaml                     # Docker Compose (API + PostgreSQL + Mailpit + MinIO + video-worker)
│   ├── Dockerfile.dev
│   └── Dockerfile.worker                # Imagem do video-worker (com FFmpeg)
├── next-frontend/                       # Frontend (Next.js 16, App Router)
│   ├── app/                             # Rotas, layouts, páginas e Route Handlers BFF
│   ├── components/                      # Componentes de auth, UI (shadcn) e ícones
│   ├── lib/                             # env, api (openapi-fetch), auth/session
│   ├── mocks/                           # MSW (handlers + server)
│   ├── tests/                           # E2E (Playwright)
│   ├── compose.yaml                     # Docker Compose (dev server)
│   └── Dockerfile.dev
├── CLAUDE.md                            # Instruções para IA
├── FC Tube.fig                          # Design system do projeto (Figma)
├── whiteboard.png                       # Quadro branco do projeto
└── README.md
```

## 📚 Fases do Projeto

| Fase | Descrição | Status |
|------|-----------|--------|
| **01** | Configuração Base do Projeto | ✅ Concluída |
| **02** | Cadastro, Login e Gerenciamento de Conta | ✅ Concluída |
| **03** | Upload e Processamento de Vídeos | ✅ Concluída |
| **04** | Gerenciamento de Vídeos e Canal | ✅ Concluída |
| **05** | Página de Visualização do Vídeo | ✅ Concluída |
| **06** | Interações Sociais (Likes, Comentários, Inscrições) | ✅ Concluída |
| **07** | Página Inicial, Busca e Finalização | ⏳ Planejada |

Detalhes completos em `docs/project-plan.md`.

## 📖 Stack Tecnológica

| Camada | Tecnologia |
|--------|------------|
| Frontend | Next.js 16, React 19, TypeScript, Tailwind CSS 4, shadcn/ui, React Hook Form + Zod, iron-session, openapi-fetch |
| Backend | NestJS 11, TypeScript, TypeORM, JWT, Argon2, Mailer (Handlebars) |
| Banco de Dados | PostgreSQL 17 |
| E-mail (dev) | Mailpit |
| Containerização | Docker, Docker Compose |
| Testes | Jest, Supertest (backend); Vitest, MSW, Playwright (frontend) |
| Qualidade | ESLint, Prettier |
</content>
