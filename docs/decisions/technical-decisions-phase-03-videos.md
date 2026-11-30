---
scope_type: phase
related_phases: [3]
status: decided
date: 2026-11-09
scope_description: "Upload de vídeos até 10GB, processamento em background (FFmpeg), storage e streaming/download"
---

# Technical Decisions — Fase 03: Upload e Processamento de Vídeos

_Subprojects in scope:_

- `nestjs-project/` — todas as capacidades desta fase são de backend/infra: endpoint de upload, serviço de storage, fila de processamento, worker FFmpeg, streaming e download. Nenhuma TD de frontend — o `next-frontend/` ainda não foi inicializado (Fase 01 registra isso) e a Fase 03 do `project-plan.md` não lista nenhuma capacidade de UI (nenhum bullet menciona Tela/Página/Área).

---

## TD-01: Protocolo de Upload de Arquivos Grandes (até 10GB)

**Scope:** Backend

**Capability:** Transversal — covers: "Upload de vídeos com suporte a arquivos de até 10GB sem impacto na performance", "Pré-cadastro automático do vídeo como rascunho ao iniciar o upload"

**Context:** Passar um arquivo de até 10GB inteiro pela API NestJS (buffer em memória ou mesmo disk-buffered multipart) trava workers do Node, estoura limites de memória/payload e não sobrevive a queda de conexão em uploads longos. A escolha do protocolo determina também QUANDO o registro de rascunho é criado (ex.: no início da sessão de upload, antes do primeiro byte do arquivo chegar).

**Options:**

### Option A: tus (resumable upload protocol)
- Protocolo HTTP aberto para upload resumível por chunks, com servidor tus (`tus-node-server` ou `@tus/server`) na frente do bucket S3-compatível (suporta storage S3 nativamente via `@tus/s3-store`).
- **Pros:** resumabilidade real em caso de queda de conexão (requisito explícito do desafio); desacopla o upload do request/response síncrono da API; cliente pode pausar/retomar.
- **Cons:** introduz um protocolo e um servidor adicional (mesmo que embarcado no processo Nest); curva de adoção para o frontend (ainda não implementado) quando a Fase 04/05 precisar consumir.

### Option B: Presigned URLs + S3/MinIO Multipart Upload direto do cliente
- A API apenas gera credenciais/URLs assinadas (`createMultipartUpload`, `uploadPart`, `completeMultipartUpload`); o cliente envia os chunks diretamente ao MinIO, sem o arquivo passar pela API.
- **Pros:** zero carga de I/O de arquivo na API Nest (escala melhor); usa primitiva nativa do S3-compatible storage já decidido; resumabilidade por parte (retry de partes individuais).
- **Cons:** lógica de resume completo (retomar depois de fechar o navegador) exige o cliente persistir `uploadId`/ETags das partes — mais responsabilidade no frontend; menos "out of the box" que tus.

### Option C: Multipart/form-data streaming direto para o storage (sem buffer em disco/memória)
- A API recebe o multipart request e faz streaming (pipe) direto para o MinIO sem bufferizar o arquivo completo (ex.: `busboy` + stream para `PutObject`).
- **Pros:** simples, um único request, sem protocolo extra.
- **Cons:** não é resumível — qualquer queda de conexão exige reenviar os 10GB do zero, violando o "Pontos de Atenção" do desafio que pede suporte a resume; mantém o arquivo trafegando pela API (ainda que em streaming), ocupando a conexão HTTP por todo o tempo do upload.

**Recommendation:** **Option A (tus)** — é o único approach que entrega resumabilidade de verdade (requisito explícito dos "Pontos de Atenção") sem empurrar toda a complexidade de multipart S3 manual para um frontend que ainda nem existe; `@tus/s3-store` já integra nativamente com storage S3-compatible (MinIO), então a API não precisa proxyar os bytes do arquivo — o tus-server grava direto no bucket.

**Decision:** Option A (tus)
**Libraries:** @tus/server, @tus/s3-store

---

## TD-02: Biblioteca de Fila / Processamento em Background

**Scope:** Backend

**Capability:** Capability: "Serviço de processamento em segundo plano (filas)"

**Context:** O processamento de vídeo (extração de metadados + geração de thumbnail) é pesado e não pode rodar no mesmo request/processo que atende HTTP. É preciso uma fila de jobs duráveis, com retry, para o worker consumir após o upload completar.

**Options:**

### Option A: BullMQ (Redis)
- Fila baseada em Redis, madura, com dashboard (Bull Board), retries configuráveis, concorrência por fila.
- **Pros:** padrão de mercado para filas em Node/Nest; boa integração via `@nestjs/bullmq`; performance de fila dedicada.
- **Cons:** introduz Redis como nova peça de infra no Compose — mais um serviço para subir/manter/testar, quando o projeto já tem Postgres disponível.

### Option B: pg-boss (PostgreSQL)
- Fila implementada sobre tabelas do próprio Postgres (`LISTEN/NOTIFY` + polling), sem infra nova.
- **Pros:** reaproveita o Postgres já decidido e rodando no Compose (TD de config da Fase 01); menos um serviço para orquestrar/testar em CI; transações de job podem compartilhar conexão com o restante do domínio.
- **Cons:** throughput/latência inferiores ao Redis em cenários de alto volume (não é o caso aqui — um vídeo = um job de processamento); menos adotado no ecossistema Nest (sem módulo oficial `@nestjs/pg-boss`, precisa de um provider customizado).

### Option C: @nestjs/bull (Bull "clássico", Redis)
- Predecessor do BullMQ, mesma dependência de Redis, API mais antiga.
- **Pros:** nenhum relevante — é o antecessor descontinuado do BullMQ.
- **Cons:** projeto em manutenção reduzida comparado ao BullMQ; sem motivo para escolher sobre a Option A.

**Recommendation:** **Option B (pg-boss)** — o volume de jobs desta fase (um job de processamento por vídeo enviado) não justifica introduzir Redis como nova dependência de infra só para a fila; manter tudo em Postgres reduz o número de serviços no Compose (e nos testes de integração, que já usam o Postgres do projeto) sem perda prática de requisitos funcionais.

**Decision:** Option B (pg-boss)
**Libraries:** pg-boss

---

## TD-03: Pipeline de Processamento de Vídeo (FFmpeg) — metadados e thumbnail

**Scope:** Backend

**Capability:** Transversal — covers: "Processamento automático do vídeo após upload (extração de duração e metadados)", "Geração automática de thumbnail a partir de um frame do vídeo"

**Context:** Tanto a extração de metadados (duração, resolução, codec) quanto a geração de thumbnail dependem do FFmpeg/FFprobe rodando sobre o arquivo já armazenado. É a mesma dependência binária e o mesmo ponto de execução (worker consumindo o job da fila), então as duas capacidades compartilham uma única decisão de ferramenta.

**Options:**

### Option A: fluent-ffmpeg
- Wrapper Node mais usado para FFmpeg, API fluente (`.screenshots()`, `.ffprobe()`) sobre o binário `ffmpeg`/`ffprobe` do sistema.
- **Pros:** API de alto nível já cobre os dois casos (metadata via `ffprobe`, thumbnail via `.screenshots()`); amplamente documentado; menor código boilerplate.
- **Cons:** projeto com baixa atividade de manutenção recente; ainda depende do binário `ffmpeg` instalado na imagem do worker (precisa adicionar ao Dockerfile).

### Option B: child_process direto (`execa`/`spawn`) chamando `ffmpeg`/`ffprobe`
- Monta os comandos CLI manualmente e dispara via `child_process.spawn` ou `execa`.
- **Pros:** controle total sobre os flags do FFmpeg, sem camada de abstração extra; menos uma dependência npm.
- **Cons:** reimplementa parsing de saída do `ffprobe` (JSON) e orquestração de processo que o fluent-ffmpeg já resolve; mais código para manter e testar.

**Recommendation:** **Option A (fluent-ffmpeg)** — cobre as duas capacidades (metadata + thumbnail) com uma API testada e concisa, evitando reimplementar parsing de `ffprobe`; o binário `ffmpeg` precisa ser adicionado à imagem do worker independente da opção escolhida, então essa dependência de infra não é um argumento a favor da Option B.

**Decision:** Option A (fluent-ffmpeg)
**Libraries:** fluent-ffmpeg

---

## TD-04: Cliente/SDK de Storage (S3-compatible / MinIO)

**Scope:** Backend

**Capability:** Capability: "Serviço de armazenamento de arquivos (vídeos e thumbnails)"

**Context:** O object storage (S3/MinIO) já é dado pelo desafio como infra fixa. Falta decidir qual client a API/worker usam para falar com ele (upload de thumbnail processado, leitura para streaming/download, geração de URLs assinadas).

**Options:**

### Option A: @aws-sdk/client-s3 (AWS SDK v3)
- SDK oficial da AWS, compatível com qualquer storage que implemente a API S3 (incluindo MinIO), modular (importa só os comandos usados).
- **Pros:** padrão de fato para integração S3-compatible no Node; mesma lib funciona em MinIO (dev/Compose) e em um S3 real de produção sem trocar código; suporta geração de presigned URLs e multipart nativamente — reaproveitado pelo `@tus/s3-store` da TD-01.
- **Cons:** API mais verbosa (comando por operação) comparado a SDKs dedicados do MinIO.

### Option B: minio (SDK oficial do MinIO)
- Client Node oficial do projeto MinIO.
- **Pros:** API mais simples para operações básicas de bucket/objeto.
- **Cons:** acopla o código a uma API específica do MinIO — trocar para um S3 real (AWS, outro provider) em produção exigiria reescrever a camada de storage; o `@tus/s3-store` da TD-01 já espera a interface do AWS SDK, então escolher este SDK duplicaria clients diferentes para a mesma responsabilidade.

**Recommendation:** **Option A (@aws-sdk/client-s3)** — mantém um único client S3-compatible reaproveitado tanto pela API (streaming/download/URLs assinadas) quanto pelo `@tus/s3-store` da TD-01, e não acopla o projeto ao MinIO especificamente — relevante já que o "Object Storage" é tratado no `project-plan.md` como S3/MinIO intercambiáveis.

**Decision:** Option A (@aws-sdk/client-s3)
**Libraries:** @aws-sdk/client-s3, @aws-sdk/s3-request-presigner

---

## TD-05: Estratégia de Identificador Único / URL do Vídeo

**Scope:** Backend

**Capability:** Capability: "URL única por vídeo, sem conflito com outros vídeos"

**Context:** O identificador do vídeo é usado tanto como chave primária da entidade `Video` no Postgres quanto como parte da key do objeto no storage e da URL pública — precisa ser gerado sem round-trip ao banco (para nomear o objeto no storage antes mesmo do registro ser persistido) e sem colisão.

**Options:**

### Option A: UUID v4
- Identificador aleatório de 128 bits, gerado em memória (`crypto.randomUUID()`), sem dependência de sequência do banco.
- **Pros:** zero chance prática de colisão; gerável no momento em que o upload começa (antes de qualquer persistência), permitindo nomear a key do storage e criar o rascunho na mesma operação; nenhuma dependência nova (nativo no Node).
- **Cons:** não é ordenável por tempo de criação (índices por `created_at` separado se a ordenação cronológica for necessária).

### Option B: UUID v7
- Variante de UUID com os primeiros bits derivados de timestamp, mantendo unicidade mas ordenável lexicograficamente por criação.
- **Pros:** mesma garantia de unicidade da Option A, com o benefício extra de ordenação cronológica implícita (útil para listagens futuras por "mais recentes").
- **Cons:** requer lib externa (`uuid` já cobre v7, mas é preciso fixar a versão com suporte) ou implementação manual; ganho de ordenação não é um requisito desta fase (não há bullet de listagem/ordenação na Fase 03).

**Recommendation:** **Option A (UUID v4)** — atende o requisito de unicidade sem dependências extras (nativo via `crypto.randomUUID()`), e a vantagem de ordenação do UUID v7 não é exigida por nenhuma capacidade desta fase; se a ordenação por data vier a importar em fases futuras (ex.: Fase 07 — home/busca), isso é resolvido pelo campo `created_at` da entidade, não pelo ID.

**Decision:** Option A (UUID v4)
**Libraries:** —

---

## TD-06: Estratégia de Entrega — Streaming de Reprodução e Download

**Scope:** Backend

**Capability:** Transversal — covers: "Reprodução via streaming (sem necessidade de download completo)", "Download do vídeo pelo usuário"

**Context:** Tanto a reprodução (streaming parcial, sem baixar o arquivo inteiro antes de tocar) quanto o download completo precisam ler o objeto do storage e entregá-lo ao cliente; a diferença está em como a API expõe esse acesso (proxy vs redirecionamento).

**Options:**

### Option A: Presigned URLs diretas do storage (API só gera a URL)
- A API gera uma URL assinada com expiração curta e redireciona o cliente para o MinIO/S3; o cliente (navegador/player) faz o `Range` request e o download diretamente contra o storage.
- **Pros:** zero carga de I/O de vídeo na API Nest — o storage já suporta `Range` requests nativamente (necessário para o player HTML5 fazer seek); escala para arquivos grandes sem segurar conexões HTTP longas na API.
- **Cons:** expõe a URL do storage (ainda que assinada/temporária) ao cliente; exige CORS configurado no bucket para o domínio do frontend.

### Option B: Proxy via API (Nest lê o stream do storage e repassa ao cliente)
- A API faz `GetObject` com o `Range` header recebido e repassa o stream (`res.pipe`) para o cliente, nunca expondo a URL do storage.
- **Pros:** API controla totalmente o acesso (ex.: pode checar visibilidade "unlisted" por request, útil para a Fase 04/05); nenhuma configuração de CORS no bucket.
- **Cons:** cada reprodução/download consome uma conexão HTTP + I/O de proxy na API, pelo tempo todo da sessão de streaming — exatamente a carga que o tus (TD-01) evitou no upload; não escala tão bem quanto servir direto do storage.

**Recommendation:** **Option A (Presigned URLs)** — mantém a API fora do caminho crítico de I/O de vídeo (consistente com a decisão de upload da TD-01, que também tira o arquivo da API), e o suporte nativo a `Range` requests do storage S3-compatible atende tanto streaming com seek quanto download completo sem código de proxy adicional; controles de visibilidade (ex. "unlisted") ficam resolvidos na geração da URL assinada (a API decide se assina ou nega antes de redirecionar), sem precisar proxyar bytes.

**Decision:** Option A (Presigned URLs)
**Libraries:** —

---

## TD-07: Modelo de Execução do Worker de Processamento

**Scope:** Repo-wide

**Capability:** Transversal — covers: "Serviço de processamento em segundo plano (filas)", "Processamento automático do vídeo após upload (extração de duração e metadados)"

**Context:** O worker que consome a fila (TD-02) e roda o FFmpeg (TD-03) precisa de um modelo de execução e de um serviço no Compose. A decisão afeta a imagem Docker (precisa do binário `ffmpeg`), a forma de deploy e como o worker acessa o Postgres/storage.

**Options:**

### Option A: Processo Nest separado no mesmo codebase, outro serviço no Compose
- Um segundo `main.ts`/bootstrap (ex.: `worker.ts`) dentro do mesmo projeto Nest, reaproveitando os módulos de domínio (entidades, TypeORM, config), subido como outro serviço no `compose.yaml` com a mesma imagem (`Dockerfile.dev`) mas comando diferente (ex.: `npm run start:worker`).
- **Pros:** reaproveita 100% da configuração TypeORM/entidades/DTOs já existentes (nenhuma duplicação de modelo de dados); mesmo pipeline de build/imagem; simples de testar em integração (mesmo processo de boot do Nest, só troca o entrypoint).
- **Cons:** a imagem precisa do binário `ffmpeg` instalado mesmo que a API "principal" não use — ou separa em duas imagens (API sem ffmpeg, worker com ffmpeg) a partir do mesmo `Dockerfile.dev` com multi-stage/target.

### Option B: Worker como serviço completamente independente (código/imagem própria)
- Um subprojeto novo (ex.: `video-worker/`), com seu próprio `package.json`, conectando diretamente ao Postgres via queries próprias (sem reaproveitar entidades TypeORM do Nest).
- **Pros:** isolamento total de dependências (a imagem do worker não carrega `@nestjs/*` nem o restante do framework web).
- **Cons:** duplica o modelo de dados (schema da tabela `videos` precisa ser conhecido/mantido em dois lugares); mais um subprojeto para versionar, testar e manter consistente com as migrations do Nest — risco direto de divergência de schema, que o `CLAUDE.md` do projeto pede para evitar (reuso de padrões, não retrabalho).

**Recommendation:** **Option A (processo Nest separado, mesmo codebase)** — evita duplicar o modelo de dados e as migrations entre dois subprojetos, que é exatamente o tipo de divergência que o `CLAUDE.md` do projeto pede para não introduzir; o custo de ter `ffmpeg` numa imagem a mais no Compose é aceitável e resolvido com um Dockerfile multi-stage dedicado ao worker.

**Decision:** Option A (processo Nest separado, mesmo codebase)
**Libraries:** —

---

## TD-08: Ciclo de Status do Vídeo e Tratamento de Falha no Processamento

**Scope:** Backend

**Capability:** Transversal — covers: "Pré-cadastro automático do vídeo como rascunho ao iniciar o upload", "Processamento automático do vídeo após upload (extração de duração e metadados)"

**Context:** O vídeo passa por estados distintos entre o início do upload e ficar disponível para reprodução (rascunho → em processamento → pronto/erro). É preciso definir o conjunto de estados, as transições válidas e o que acontece quando o job de processamento (TD-02/TD-03) falha — já que o worker roda assíncrono e sem supervisão direta do usuário.

**Options:**

### Option A: Máquina de estados simples na própria entidade (`status` enum) + retry da fila
- Coluna `status` (`draft` → `processing` → `ready` | `failed`) na entidade `Video`; transições feitas pelos handlers do worker/API; falhas usam o mecanismo de retry nativo da fila (TD-02) com número de tentativas limitado, e só marcam `failed` após esgotar os retries.
- **Pros:** modelo simples, direto de consultar (`WHERE status = 'ready'`) e de expor na API; reaproveita o retry já embutido na lib de fila escolhida, sem reimplementar backoff; falha vira um estado visível do próprio recurso, sem tabela extra.
- **Cons:** não guarda histórico de tentativas/erros anteriores (só o estado atual) — se for preciso auditar por que um vídeo falhou, só resta olhar logs do worker.

### Option B: Máquina de estados + tabela de eventos/histórico de processamento
- Além da coluna `status`, uma tabela `video_processing_events` (ou similar) registra cada transição com timestamp e, em caso de erro, a mensagem/causa.
- **Pros:** histórico auditável de cada tentativa de processamento, útil para debug e para uma futura tela de "detalhes do processamento".
- **Cons:** nenhuma capacidade desta fase pede histórico/auditoria de processamento — é uma estrutura adicional sem requisito que a justifique agora; pode ser introduzida depois sem migração destrutiva (tabela nova, não altera a `Video`).

**Recommendation:** **Option A (status enum na entidade + retry da fila)** — cobre exatamente o que a Fase 03 pede (rascunho → processando → pronto/erro, visível na entidade) sem introduzir uma tabela de auditoria para a qual não há capacidade definida; o retry e o esgotamento de tentativas antes de marcar `failed` ficam delegados ao mecanismo da fila escolhida na TD-02, evitando reimplementar backoff/retry na camada de domínio.

**Decision:** Option A (status enum + retry da fila)
**Libraries:** —

---

## Decisions Summary

| ID | Scope | Decision | Recommendation | Choice |
|----|-------|----------|---------------|--------|
| TD-01 | Backend | Protocolo de Upload (10GB) | Option A (tus) | Option A (tus) |
| TD-02 | Backend | Biblioteca de Fila | Option B (pg-boss) | Option B (pg-boss) |
| TD-03 | Backend | Pipeline FFmpeg (metadata + thumbnail) | Option A (fluent-ffmpeg) | Option A (fluent-ffmpeg) |
| TD-04 | Backend | SDK de Storage S3-compatible | Option A (@aws-sdk/client-s3) | Option A (@aws-sdk/client-s3) |
| TD-05 | Backend | Identificador único do vídeo | Option A (UUID v4) | Option A (UUID v4) |
| TD-06 | Backend | Streaming e Download | Option A (Presigned URLs) | Option A (Presigned URLs) |
| TD-07 | Repo-wide | Modelo de execução do worker | Option A (processo Nest separado, mesmo codebase) | Option A (processo Nest separado, mesmo codebase) |
| TD-08 | Backend | Ciclo de status e falha de processamento | Option A (status enum + retry da fila) | Option A (status enum + retry da fila) |
