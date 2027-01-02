# AGENTS.md

Guia para agentes de IA (e humanos) trabalhando neste repositório.

## O que é este projeto

Radrasys — sistema interno de gestão (logística, qualidade, comercial,
financeiro, produção, RH) originado do template "Manus webdev fullstack", mas já sem
nenhuma dependência do Forge (Manus) ou do Gemini — banco é Postgres, auth é
Better Auth local-only, LLM é OpenAI, storage é UploadThing (ver
`docs/webdev-template-guide.md` para as convenções originais do
template — **cuidado**: esse doc ainda descreve o template original em
MySQL/Manus OAuth/Forge "puro"; onde ele divergir do que está escrito aqui,
este AGENTS.md vale, não ele).

Stack: React 19 + Tailwind 4 + Vite 7 no client (SPA servida pelo próprio
Express); Express 4 + tRPC 11 no server (`superjson` como transformer —
`Date`/`Map`/etc. atravessam o wire sem serialização manual); Drizzle ORM
**sobre PostgreSQL (Neon)**, driver `@neondatabase/serverless` com Drizzle `neon-serverless`;
autenticação própria via **Better Auth** (local-only, e-mail+senha); LLM via
**OpenAI** (`server/_core/llm.ts`); storage de arquivo via **UploadThing**
(`server/db/storage.ts`).

⚠️ **Migração em andamento MySQL→PostgreSQL + auth própria (Better Auth) —
Fases 1-3 concluídas, falta a Fase 5.** O banco já é Postgres de verdade e
a auth já é 100% Better Auth (Fases 1-3); só falta a Fase 5 (remover
`mysql2` do `package.json` — continua ali só porque nada mais depende
dele, é limpeza final, sem urgência funcional). Plano completo, histórico
do que já foi feito: `docs/migracao-postgres-better-auth.md`.

## Norte do Comercial: CPQ (Configure, Price, Quote)

**CPQ Letreiros Express** é um produto de **Configurar, Preço e Orçamento**:

- **Configure / Configurar:** escolher produto, composição, kits, modelos,
  variações e medidas do nesting; permitir ajustes rastreáveis.
- **Price / Preço:** transformar escolhas e medidas em consumo, custo, preço e
  margem, com regras comerciais e validações de engenharia.
- **Quote / Orçamento:** emitir uma proposta revisada, com snapshot do cálculo,
  apresentação para o cliente e registro da resposta.

Ao desenvolver Produtos, CPQ Letreiros Express, Propostas e integrações,
tratar cada orçamento como uma configuração rastreável: **produto →
composição (matérias-primas e kits) → modelos → variações → medidas do nesting
→ consumo → custo → preço e margem → proposta**. O objetivo é montar propostas
complexas em minutos, com revisão explícita dos dados que afetam preço e
engenharia. Esta seção define a direção do produto; não significa que todos
esses controles já estejam implementados.

- Reaproveitar composições importadas, modelos, variações e configurações
  aprovadas, mantendo a liberdade de incluir, excluir e ajustar materiais em
  cada orçamento. As escolhas devem recalcular consumo e preço imediatamente.
- Exibir a origem, unidade, fórmula, quantidade e custo de cada insumo e a
  regra que formou o preço. Custo ausente, unidade incompatível ou medida
  essencial desconhecida devem ficar visíveis e impedir a emissão até serem
  resolvidos; nunca assumir custo zero silenciosamente.
- Centralizar no servidor o cálculo definitivo de consumo, preço e margem.
  Ajustes manuais precisam de validação de margem; exceções abaixo do piso
  exigem aprovação identificável. Salvar um snapshot versionado dos dados,
  regras e decisões usados na proposta emitida.
- Na formação do preço, manter cada centro percentual separado para gestão e
  atribuí-lo a um grupo com uma base de cálculo explícita. Calcular cada taxa
  pela base de referência informada manualmente (inicialmente R$ 300.000,00 de
  faturamento médio mensal, editável para simular ponto de equilíbrio); somar
  uma vez as alíquotas válidas de cada
  grupo e aplicar o total uma vez à base daquele grupo. Centros na mesma base
  podem compartilhar um grupo; grupos com bases diferentes ficam separados.
  Preservar no snapshot o grupo,
  a base de incidência, a base de referência, os centros participantes, as
  alíquotas individuais, a soma e o valor resultante. Alíquota ausente ou base
  incompatível fica pendente de revisão.
  A metodologia está registrada em `docs/configurador-inteligente-vendas.md`.
  Nas abas `Precificação > Equipe e processos` e `Custos por centro`, o vínculo
  de cada centro ao grupo é editável e espelhado. A aba `Custos por centro`
  também permite vincular, mover e desvincular centros pelo resumo do grupo,
  mostra as alíquotas individuais, o custo total dos centros agrupados e a soma
  dos demais centros sem grupo (inclui Expedição). O simulador usa a mesma base
  manual; o cálculo ainda não alimenta os preços das propostas.
- Validar medidas e limites físicos do nesting, desperdício e compatibilidade
  entre peças, materiais, modelos e variações antes de liberar a proposta.
  Priorizar padrões úteis, importação de dados e um resumo claro do que falta
  para cotar, de modo que a rapidez não dependa de digitação repetida.
- Visão futura: cada projeto começa numa interface conversacional do CPQ; o
  vendedor anexa imagens e explica por texto ou áudio o letreiro desejado.
  O briefing editável orienta a busca de modelos e materiais reais do MubiSys,
  usando também tags de contexto cadastradas nos produtos, a estimativa de
  cores, o redesenho, a validação da geometria, o nesting e a proposta. O chat
  coleta tipo de iluminação, origem das medidas e nível de acabamento; pode
  comparar versões prontas para instalar e semiacabadas. IA deve mostrar
  evidências e incertezas, sem inventar itens, custos ou medidas. Materiais,
  cores, desenho, medidas extraídas e opções de produto precisam ser confirmados;
  quantidades vêm de geometria validada; todo preço automático continua exigindo
  aprovação humana.

Plano de melhorias e riscos atuais: `docs/configurador-inteligente-vendas.md`.

**Nome público do configurador:** CPQ Letreiros Express. A página canônica é
`/cpq-letreiros-express.html`; `/estudio-letra-caixa.html` redireciona para ela
preservando a query string dos links de cotação antigos. Nomes técnicos já
persistidos (`estudio_*`, `/api/letra-caixa/*`, `[ESTUDIO_COTACAO_V1]`) continuam
iguais para manter dados e integrações compatíveis. Use o nome novo em toda
interface, proposta e documentação atual.

As configurações globais do CPQ e o painel **Precificação** compartilham a linha
`estudio_configuracoes.configuracaoJson`. Preserve campos desconhecidos ao
salvar: o CPQ usa `__cpq_revision` e a Precificação usa `__precificacao_v1`, com
versões independentes. Toda gravação do CPQ deve validar apenas seus campos,
bloquear versões antigas com conflito e mesclar sobre o JSON lido dentro de
transação com `SELECT FOR UPDATE`; nunca substituir o JSON inteiro. A
Precificação só pode ler ou alterar sua chave reservada, exige sessão e acesso
concedido a cada usuário, e não cria a linha global se ela estiver ausente.
Essas regras permitem compartilhar o estado da página sem migration; mantenha-as
se a persistência for reorganizada.

A quinta aba da Precificação, **Portfólio e classes de margem**, mostra três
colunas com produtos, acabamentos e venda direta, listando cada item e sua
margem de trabalho. PVC, 3D simples, galvanizado cru e PVC cru ou colorido de
fábrica usam a margem básica; ACM, latão e inox usam a intermediária. Instalação
de LED, colagem de acrílico, pintura e outros acabamentos usam a margem de
acabamentos e projetos complexos. Módulos e fitas de LED, fontes chaveadas e
blindadas, chapas e outros itens de venda direta usam margem de 31%. A
referência de margens (`profitReference.version = 3`) mantém três classes
editáveis para produtos semiacabados (básica, intermediária e avançada). O
simulador evita reduzir o
preço ao cruzar uma faixa de ticket e exibe a margem efetiva quando aplica essa
proteção. Acrílico é cobrado por
metro de perímetro, LED por módulo e pintura por m² líquido; a mão de obra
adicional considera objetos atendidos e objetos menores que 11 cm. A embalagem
fica na base e é rateada por m² na Expedição, fora dos três adicionais. Tempos
e custos sem medição ficam vazios; 2 min por objeto e 1 min extra para peças
menores de 11 cm são hipótese inicial informada para fixação de LED e precisam
ser validados. Fontes chaveadas, módulos e fitas de LED têm piso por SKU,
calculado a partir do custo posto e de percentuais comerciais informados. A
configuração salva esses dados em `state.commercialPricing` e atualiza
`modelVersion` para 27. Cada processo salva a classe de margem escolhida para o
CPQ. O portfólio fica em `state.portfolio` e mantém cards de leitura; `Editar
portfólio` abre o rascunho de cadastro e `Salvar alterações` ou `Cancelar`
conclui a edição. Há cadastro de produtos, acabamentos e venda direta; produtos
e acabamentos selecionam uma das quatro classes, e cada item de venda direta
tem percentual próprio editável. A chave
reservada de precificação compartilhada continua preservando campos
desconhecidos. Os valores são hipóteses comerciais
e não alteram o preço de propostas emitidas.

Na aba Metodologia do CPQ, cartões por faixa exibem o preço calculado por R$
100 de ticket em cada classe e a variação percentual ao avançar entre margens.
Os valores acompanham as alterações na tabela editável.

No resumo de custos por centro, exiba o subtotal mensal e o custo por hora dos
valores conhecidos mesmo quando faltar a remuneração de parte da equipe, com
a indicação `parcial` e a pendência identificada. Esse subtotal é apenas uma
visualização; não substitui o custo definitivo usado pelos processos. Sem
capacidade útil válida, mantenha o custo por hora pendente.
Nos centros com processos por hora, a base padrão é 140 horas úteis por FTE em
mês completo, multiplicada pelo FTE alocado e pela dedicação. O custo-hora-pessoa
divide o custo mensal total do centro por essa capacidade. Cada processo mantém
seu número de colaboradores simultâneos: o esforço é calculado em minutos-pessoa
e o tempo de relógio por unidade divide esse esforço pela equipe simultânea.
Cada centro mostra uma seção retrátil com essas fórmulas e a capacidade
calculada para o período.
Essa metodologia é exibida nos centros Corte Router, Corte CO2, Corte Fibra,
Pintura, Dobra e Vinco de Perfil, Solda, Projetos, Supervisão, Logística,
Montagem e Elétrica (cadastrada no CPQ como Montagem de Letreiros) e no processo
Impressão 3D dentro de Projetos. ADM Geral e Marketing por percentual,
Expedição por m² e o centro auxiliar Compartilhado/Rateio ficam fora.
Processos comparáveis podem ativar `Nivelar custo/hora`: cada processo usa a
mesma tarifa por hora-pessoa do centro, como se pudesse consumir sozinho a
capacidade. O volume histórico do período selecionado estima tempo por unidade
e reconcilia a capacidade total; sua proporção não reserva capacidade futura.
O controle exige histórico completo, mesma unidade e mesma equipe simultânea.
Em Solda, as equipes dedicadas são niveladas separadamente por grupo, sem
misturar solda e polimento. Processos travados ou com postos alternativos
precisam de revisão manual. Pintura já usa ponderação por volume.
O custo mensal do ADM Geral fica centralizado e não é rateado nos custos por
hora ou por m² dos setores. O resumo mensal da operação inclui o ADM uma única
vez como custo de origem. A participação percentual de cada centro vinculado
é calculada como custo mensal completo dividido pelo faturamento médio mensal
informado manualmente, que começa em R$ 300.000,00 e pode ser alterado para
simular o ponto de equilíbrio. A base manual é compartilhada pelos grupos e
simuladores. `Precificação > Equipe e processos` e `Custos por centro` mostram
e editam o mesmo grupo por centro; o resumo dos grupos mostra o custo agrupado,
a participação percentual, os demais centros sem grupo e a Expedição. O
simulador didático usa a soma dos grupos configurados para mostrar o rateio no
pedido; a formação ainda não alimenta os preços das propostas. A metodologia
tem quatro momentos:
(1) matéria-prima + processos de fabricação + embalagem formam a base direta;
(2) somar as alíquotas de cada grupo com a mesma base e aplicar o rateio uma
vez; (3) usar o ticket após o rateio para selecionar a faixa e a margem na
tabela de lucro; (4) fechar o preço com impostos e comissão de venda. As
margens, o imposto inicial de 10% e a comissão inicial de 3,6% são salvos em
`state.profitReference` e podem ser editados nas abas `Margens de lucro` e
`Metodologia do CPQ`. Como os grupos, a margem, impostos e comissão são parcelas
do preço de venda, o preço final é `base direta ÷ (1 − soma dos percentuais)`.
O cálculo bloqueia soma igual ou superior a 100%. Validar alíquotas efetivas
e bases tributárias antes de integrar o cálculo às propostas.

## Gerenciador de pacotes

O build (`yarn build`) grava
`dist/public/build-info.json` com o SHA completo do commit de origem e o estado
da árvore-fonte (`clean`, `dirty` ou `unknown`), e registram ambos no log do
build. No GitHub Actions usa `GITHUB_SHA`; no Coolify usa `SOURCE_COMMIT`;
localmente usa `git rev-parse HEAD`. O arquivo não
contém variáveis de ambiente nem credenciais.

**Yarn (classic, 1.x)** — não use `npm install` nem `pnpm`. O projeto foi
migrado de pnpm para yarn; o lockfile é `yarn.lock`.

```bash
yarn install     # instala dependências (roda patch-package automaticamente)
yarn dev         # servidor de desenvolvimento (Vite + Express na mesma porta)
yarn build       # build de produção (client via Vite, server via esbuild)
yarn start       # roda o build de produção
yarn run check   # tsc --noEmit (app) + tsconfig.cpq3d.json + tsconfig.e2e.json
                 # + tsc -p tsconfig.e2e.json (Playwright/fixtures), ver o comentário abaixo;
                 # ver "CPQ renderização 3D") — precisa do "run"! `yarn check`
                 # sozinho dispara o comando nativo do Yarn (valida lockfile),
                 # não o script do package.json, e retorna resultado errado
yarn test        # wrapper seguro; exige TEST_DATABASE_URL local de teste
yarn test:e2e:school # Playwright no Chromium; exige banco de teste migrado e seed E2E
yarn test:e2e:marketing # Playwright da Visão Geral de Marketing; fixture local, sem banco
yarn e2e:seed     # cria fixtures da Escola somente no TEST_DATABASE_URL local
yarn test:e2e:crm # build client + fluxos de restauração do CRM com APIs simuladas
yarn test:safety # guardas e regressões puras do CRM; não acessa banco
yarn format      # prettier --write .
yarn db:generate # drizzle-kit generate, sem alterar banco
yarn db:migrate  # migration protegida por alvo, identidade e confirmação
yarn db:push     # PROIBIDO — nunca use (ver "Banco de dados e fluxo de entrega")
```

Variáveis de ambiente: ver `.env.example`. `DATABASE_URL` (string de conexão
**PostgreSQL**, ex: `postgresql://user:pass@host/db?sslmode=require` — o
projeto roda contra Neon) é obrigatória para rodar o server ou scripts de
banco. Migrations exigem também `DB_MIGRATION_TARGET`, ambiente coerente,
identidade esperada (host/porta/banco) e confirmação específica do alvo. Os
testes exigem `TEST_DATABASE_URL` em loopback e com nome de banco de teste/CI.
Ver `docs/protecao-ambientes-banco-publicacao.md`.

## Banco de dados e fluxo de entrega

Antes de criar **qualquer migration Drizzle**, sincronize a branch com a `main`
remota mais recente (`git fetch origin` e integre `origin/main`). Só então gere
a migration, revise o SQL, confirme que o journal está em ordem e que não há
colisão de sequência.

Fluxo obrigatório de entrega: valide localmente com `yarn run check` e
`yarn build`; se houver migration, aplique-a no banco de destino antes
da publicação; integre e faça commit do resultado na `main`; por fim, execute
`git push origin main`. O push para `main` dispara a publicação automática no
**Coolify** (app `radrasis`, nixpacks, `yarn build` + `yarn start`, porta 3000,
auto-deploy ligado). A Vercel não é mais usada (saída em 10/12/2026): não
reintroduza `vercel.json`, handler serverless nem ramos `VERCEL_*`.

**Site público do Guia de Fornecedores** ("Encontre parceiros mais próximos de
você"): página estática em `client/public/guia/` (`index.html` +
`profile-view.mjs`), servida pelo próprio app quando o host é
`acheigrafica.com`/`www.acheigrafica.com` (`GUIA_FORNECEDORES_HOSTS`;
`server/routes/site-guia-fornecedores.ts`). Nesse host só respondem a página e
`/api/publico/guia-fornecedores*` (mesma origem); outro caminho redireciona para
`/` e outra API dá 404. Antes era um projeto Vercel à parte
(`guia-letreiros-express`) que chamava `radrasis-v2.vercel.app`; editar o guia
agora é editar esses dois arquivos. O domínio precisa estar nos Domains do app
no Coolify e com o DNS apontando para o servidor.

No Guia interno, **Atualizar telefones do MubiSys** percorre o cadastro em
segundo plano no processo Node. A tela consulta o progresso e mostra os números
trocados e os telefones preenchidos separadamente. A comparação usa o número
normalizado do perfil. Uma falha permite retomar da página pendente por até
15 minutos no mesmo processo.

**Hospedagem (Coolify):** domínios `radrasis.com` (canônico, `BETTER_AUTH_URL`)
e `www.radrasis.com`; DNS na Cloudflare em modo Proxied, então a requisição
passa por dois proxies (Cloudflare + Traefik) e `trust proxy` usa 2 saltos
(`TRUST_PROXY_HOPS`). O app é um processo Node único de vida longa: rate
limiting em memória vale; mais de uma réplica exigiria store compartilhado.
Vários limites do código (corpo de 4,5 MB nas rotas de imagem, lotes que
"cabem em 60 s") nasceram da Vercel; continuam valendo, mas podem ser revistos.

No runtime normal, consultas avulsas por `getPool().query()` usam HTTP via
Neon. Transações Drizzle (`db.transaction`) reservam um `PoolClient` por
WebSocket e exigem runtime Node com suporte a WebSocket. Dentro do callback,
use apenas o `tx` recebido para garantir que todas as queries participem da
mesma transação. O wrapper `yarn test` valida `TEST_DATABASE_URL` e seleciona
`pg` com o adapter `node-postgres` somente no processo de teste; essa conexão
deve apontar ao mesmo PostgreSQL local descartável validado pelo wrapper.

Logs de banco devem usar `safeErrorType()` (`server/db/db-connection.ts`) para
registrar apenas a categoria segura do erro. Não registre SQL, parâmetros,
payloads de clientes nem objetos de erro do driver.

Dialeto: **PostgreSQL** (`drizzle.config.ts` tem `dialect: "postgresql"`).

⛔ **Regra inviolável: nunca use `yarn db:push` nem `drizzle-kit push`**, em
nenhum banco e com nenhuma justificativa. O push altera a estrutura sem gravar
migration nem recibo em `drizzle.__drizzle_migrations`, e o banco passa a
divergir do repositório sem que ninguém perceba. **Toda modificação nas tabelas
do banco (tabela, coluna, tipo, enum, índice, constraint) exige uma migration**
gerada por `drizzle-kit generate`, revisada, commitada junto com o
`schema.ts` e aplicada com `yarn db:migrate`. Achado de 10/12/2026: produção
estava sem as estruturas das migrations 0012, 0116, 0135, 0140 e 0155–0157, e
o Guia de Fornecedores ficou zerado até elas serem reaplicadas (`0158`
reaplica 0012/0116/0135 de forma idempotente e `0159` reaplica a 0140, com
guarda para não rodar duas vezes). Causa: migrations de uma branch nunca
integrada (`codex/marketing-financeiro-metricas`, `0116_lethal_wind_dancer`
e `0117_curved_sharon_ventura`) foram aplicadas em produção; seus recibos têm
`when` maior que o das migrations da `main` geradas antes, e o migrador passou
a pular essas. **Nunca aplique migrations de branch não integrada em
produção.** Essas migrations deixaram em produção 11 tabelas fora do
`schema.ts` (`campanhas_whatsapp_contatos`, `_contato_telefones`,
`_contato_campanhas`, `_contato_tentativas`, `_contato_vinculos`,
`_contato_vinculo_auditoria`, `_inscricoes`, `_mensagens_inbound`,
`_leads_qualificados`, `campanhas_auditor_requisitos`,
`campanhas_auditor_execucoes`; só 10 linhas de teste de 21/10/2026). Nenhum
código da `main` as usa. Não foram removidas; para remover, use uma
migration. Dump anterior à correção:
`Documents/backups-radrasis/radrasis-prod-20261210-094839.dump`, fora do
repositório.

Nunca altere o schema do banco rodando SQL direto (`psql`, script one-off,
`selectQuery`/`mutationQuery` solto para `ALTER TABLE`/`CREATE TYPE`/etc.).
Toda mudança de estrutura (coluna, tipo, enum, índice) segue este fluxo:

1. Edite `drizzle/schema.ts` (tabelas em `pg-core`: `pgTable`, `pgEnum`, etc.
   — Postgres exige enums nomeados, diferente do enum inline do MySQL).
2. Rode `npx drizzle-kit generate` para gerar a migration numerada em `drizzle/`.
3. **Revise o SQL gerado antes de aplicar** — drizzle-kit não lida sozinho
   com tudo (ex: mudar os valores de um enum já em uso exige editar a
   migration à mão para adicionar um `USING CASE ...` que remapeia os
   dados já gravados; senão o `ALTER TYPE` quebra contra linhas existentes).
4. Depois de validar typecheck/build localmente, aplique com `yarn db:migrate`
   no banco de destino antes de publicar; então integre e faça commit na
   `main`, e publique com `git push origin main`. Não use `yarn db:push` para
   contornar a revisão do SQL.

Scripts one-off pra *dado* (backfill pontual, copiar de uma tabela legada)
são aceitáveis fora desse fluxo — a regra é sobre *estrutura*. Migration
sempre vai commitada junto com a mudança de `schema.ts` que a gerou.

⚠️ **Se criar uma migration à mão** (ex: só um `INSERT` de seed, sem passar
por `drizzle-kit generate`) e precisar registrar a entrada em
`drizzle/meta/_journal.json` manualmente: o `when` (timestamp) **precisa
ficar em ordem crescente estrita** com as migrations vizinhas — nunca
invente um valor arbitrário grande "pra garantir". O migrator do
drizzle-kit aplica uma migration só se seu `when` for maior que o **último**
`created_at` já gravado na tabela de controle (`drizzle.__drizzle_migrations`,
comparando 1 valor só, não por hash individual) — um `when` fora de ordem
faz a **migration seguinte** ser silenciosamente pulada (sem erro, sem
aviso, `migrate` reporta sucesso do mesmo jeito). Aconteceu de verdade em
27/09/2026 (migration 0050, manual, ganhou um "when" maior que o da 0051
gerada depois — a 0051 nunca rodou até isso ser percebido rodando os
testes). Prefira sempre gerar via `drizzle-kit generate` (mesmo que o SQL
gerado fique vazio por não haver mudança de schema, o `when` sai correto) e
só editar o SQL resultante — nunca criar o par migration+entrada do zero.

Migrations antigas do MySQL (pré-migração) foram arquivadas em
`docs/archive/mysql-migrations/` — não são mais aplicáveis, só referência
histórica caso precise comparar o design de uma tabela antes/depois.

## Autenticação (Better Auth, local-only)

`server/_core/auth.ts` — instância `betterAuth()` sobre o Drizzle adapter
(mesmo Postgres/Neon do resto do app). Só e-mail+senha (sem OAuth/social —
a plataforma Manus não é mais usada). Pontos que fogem do padrão "out of
the box" do Better Auth, todos por causa do vocabulário de negócio já
existente antes da migração (`master, admin, gestor, vendas, logistica,
producao, financeiro, empacotamento`, ver `AppRole`/`APP_ROLES` em
`drizzle/schema.ts`):

- `baseURL` = `BETTER_AUTH_URL` (`https://radrasis.com` em produção);
  `radrasis.com` e `www.radrasis.com` são confiáveis no código
  (`trustedOrigins` em `server/_core/auth.ts`); outro domínio precisa entrar
  em `BETTER_AUTH_TRUSTED_ORIGINS` (lista por vírgula). O Better Auth só
  confere a origem quando a requisição traz cookie: testar o login com `curl`
  sem cookie não revela `INVALID_ORIGIN`.

- **Hash de senha em bcrypt** (`emailAndPassword.password.hash/verify`
  sobrescritos com `bcryptjs`), não o scrypt padrão do Better Auth — mesma
  lib usada em todo o resto do app pra senha admin-provisionada.
- **Plugin `admin`**: `roles` precisa listar as 8 roles de negócio (não só
  `admin`/`user`) — o plugin rejeita em runtime qualquer `role` passado
  pra `createUser`/`setRole` que não seja uma chave desse mapa, mesmo já
  validado pelo enum do Postgres.
- **Plugin `username`**: login por e-mail OU por nome (roles sem e-mail
  real, ex. `producao`/`empacotamento`, continuam logando só com o nome).
  Usuários sem e-mail ganham um e-mail sintético interno
  (`<slug-do-nome>@local.internal`, nunca exibido) só pra satisfazer a
  coluna `email` (núcleo, obrigatória mesmo com o plugin `username`
  habilitado); o `username` de fato é o e-mail normalizado (com e-mail
  real) ou o slug do nome (sem e-mail). O client (`LocalLogin.tsx`)
  normaliza o texto digitado do mesmo jeito antes de chamar
  `signIn.username()` — replicar essa normalização (`slugifyName`) em
  qualquer novo ponto que crie ou autentique usuário sem e-mail.
- `active: "sim"/"nao"` (vocabulário usado no resto do app) é mapeado a
  partir de `banned` do Better Auth em `localUsers.list`/`.update`
  (`server/routers.ts`) — banir/desbanir via `auth.api.banUser`/`unbanUser`.

`ctx.user` (único, sem mais a síntese dupla `user`/`localUser` de antes)
é resolvido em `server/_core/context.ts` via
`auth.api.getSession({ headers: fromNodeHeaders(req.headers) })`.
`server/_core/trpc.ts` expõe `requireRole(...roles)` — middleware reusável
pra checagem de role de negócio, usado tanto em procedures
(`.use(requireRole("admin","master"))`) quanto redefinindo `adminProcedure`.
CRUD administrativo de usuários (`localUsers.create/update/delete` em
`server/routers.ts`) continua com lógica própria (modo bootstrap: se não
há nenhum usuário ainda, qualquer um pode criar o primeiro) chamando
`auth.api.createUser`/`adminUpdateUser`/`setUserPassword`/`removeUser`
diretamente — sem equivalente pronto no plugin admin pra essas regras.

Client: hook único `client/src/hooks/useAuth.ts` (substitui os antigos
`useAuth` do OAuth Manus e `useLocalAuth`) — usa
`client/src/lib/auth-client.ts` (`createAuthClient`/`useSession` do
Better Auth) pra identidade/sessão, combinado com a query tRPC
`permissions.myPermissions` (tabela `role_permissions`, intocada pela
migração) pra permissão por página. Sem sessão: sistema aberto, tudo
visível (`canAccess` retorna `true`) — comportamento deliberado, não um
bug. Gate de rota por página: `client/src/components/ProtectedRoute.tsx`.
Login: `client/src/pages/LocalLogin.tsx`.

Endpoint de CRON (`POST /api/scheduled/sincronizarOS`,
`server/sync/scheduled-sync-os-handler.ts`) usa um segredo compartilhado
simples (header `x-cron-secret` == env `CRON_SECRET`) — antes da Fase 3
checava um campo (`user.isCron`) que nunca existiu de verdade no SDK do
Manus (achado durante a migração: só funcionava por acaso/nunca, escondido
atrás de um cast `as any`). Se algo externo dispara esse endpoint
periodicamente, precisa ser reconfigurado com o novo header/segredo.

No Coolify, a sincronização das propostas abertas do CRM também tem um
agendador interno de contingência (`server/sync/crm-abertos-scheduler.ts`):
inicia após o servidor escutar e tenta novamente a cada 10 minutos em produção,
mesmo se o schedule externo do QStash falhar. Se configurado, o QStash também
pode atuar como gatilho. As atualizações dessas fatias são serializadas no processo porque a
API do MubiSys degrada com chamadas simultâneas. Ao abrir o CRM com a fatia recente
(hoje/ontem) pendente, a tela tenta sincronizá-la e recarrega os dados automaticamente;
chamadas simultâneas da mesma fatia compartilham a execução. A cobertura só é registrada
depois que os dados do cache forem persistidos. Ver `docs/cron-qstash.md`.

## Commits ao final de sprint/tarefa/fix

**Toda sprint, tarefa ou fix concluído termina com um commit** — não deixe
trabalho pronto (e validado: typecheck/testes relevantes rodados) parado
sem commitar, e não acumule várias tarefas/fixes não relacionados num
commit só. Isso vale tanto pra fases numeradas de um doc de planejamento
(ex: `docs/migracao-postgres-better-auth.md`) quanto pra qualquer tarefa
avulsa (bugfix, ajuste pontual, feature pequena) pedida fora de um doc de
sprint.

- Documentos de planejamento/sprint dividem o trabalho em fases/tarefas
  numeradas. Ao concluir uma fase ou tarefa inteira, faça um commit
  próprio pra ela antes de seguir pra próxima. Atualize o próprio
  documento (marcando a tarefa como concluída, registrando achados) como
  parte desse commit.
- Fora de um doc de sprint: ao terminar qualquer tarefa/fix pedido, revise
  o que está pendente (`git status`/`git diff`) e commit antes de
  considerar a tarefa encerrada — não espere o usuário pedir o commit
  explicitamente.
- Exceção: se o próprio usuário pedir explicitamente pra não commitar
  ainda (quer revisar antes, trabalho intermediário/experimental), respeite
  e avise que o commit ficou pendente.

**Ao final de toda tarefa** (não só as de um doc de planejamento — vale pra
qualquer trabalho concluído no repo), verifique se este `AGENTS.md`
precisa de ajuste antes de considerar a tarefa pronta: stack/dependência
nova, comando novo ou trocado, pasta/arquivo que mudou de lugar, ponta
solta que foi resolvida (remova da lista), ponta solta nova que ficou pra
trás, ou uma fase da migração que avançou (ex: Fase 3/Better Auth
concluída deve atualizar a seção de Autenticação e o aviso no topo). Se
nada mudou, não precisa tocar no arquivo — mas o hábito é checar, não
assumir que continua certo.

## Estrutura

```
client/src/          frontend (Vite root = client/)
  pages/              uma pasta por módulo (logistica/, admin/, comercial/, ...)
                       operacoes/Treinamento.tsx é a Escola Corporativa em /treinamento
                       comercial/NfCompraAuditoria.tsx confere NF-e de compra, vincula itens às matérias-primas, guarda a memória dos vínculos, permite atualizar o espelho do MubiSys e mostra o custo na unidade de destino somente quando o fator é válido
                       comercial/Precificacao.tsx exibe a calculadora privada de tempos e custos do CPQ com estado compartilhado, salvamento versionado e compartilhamento por conta do Radrasis
client/public/precificacao-equipe-regras.js  regras puras e testáveis de custo de colaboradores usadas pelo painel de custos do CPQ
  components/         componentes compartilhados entre páginas
  hooks/               hooks do app, incluindo useAuth.ts (identidade/permissões)
  lib/                 trpc.ts, auth-client.ts (client do Better Auth)
  cpq3d/               ilha React + Three.js da Visualização 3D do CPQ (fora do tsconfig principal)
client/cpq-letreiros-express.html  página do CPQ (HTML monolítico, entrada própria do Vite; mesma URL pública)
client/src/pages/financeiro/PCP.tsx  PCP operacional em /pcp; sincroniza O.S. do MubiSys automaticamente, inicia O.S. novas aguardando revisão do supervisor e só inclui as liberadas nos calendários; quando uma O.S. ativa não tem entrega no cache local, consulta a data no MubiSys antes de indicar que ela não foi informada; compara a data prometida no MubiSys com a emissão da NF, que conclui a O.S. e a remove da lista ativa; usa o cache MubiSys e o histórico já existentes; grava colaborador e nome por etapa em producao_setores e guarda o padrão de colaborador por processo em producao_capacidades_setor; a aba Processos mantém o catálogo PCP em `pcp_processos`, vincula cada processo a vários processos da Precificação pela tabela `pcp_processos_precificacao`, permite cadastrar processos personalizados e simula esforço e duração teórica pelo caminho crítico com cargas, tempos por unidade, capacidades da equipe e jornada líquida da Precificação, sem considerar filas de outras O.S. ou ausências
client/src/lib/pcpResumoPdf.ts  exporta o resumo executivo do PCP em PDF A4 retrato, com uma página, indicadores operacionais e O.S. ordenadas pela menor folga
client/src/pages/financeiro/PCPAcompanhamentoTabs.tsx  Gestão de Prazos: mostra um card resumido por O.S. com prazo de saída, previsão PCP, folga ou atraso previsto e etapa crítica; os filtros organizam atrasados e próximos seis dias úteis, e a impressão em A4 paisagem gera uma tabela com o filtro atual. Na aba O que fazer agora, lista etapas programadas por setor e data e oferece impressão A4 com checklist; admin, master e gestor podem concluir manualmente a O.S., com auditoria e remoção das listagens padrão do PCP.
client/src/pages/financeiro/PCPCalendario.tsx, PCPCalendarioMapa.tsx e PCPCalendarioSemanal.tsx  mapa expansível por O.S. com linha do tempo por etapa, prazo, progresso e colaborador; mantém a carga semanal por setor com capacidade, previsão de expedição e arraste para reagendar em uma visão própria
client/src/pages/financeiro/PCPEditarOrdemDialog.tsx  editor por O.S. para prazo, setores ativos, andamento e colaborador responsável por etapa, com atalho à O.S. no MubiSys; setor novo recebe o padrão ativo do processo; o gestor pode definir ou remover o padrão; trocas de responsável ficam no histórico; setores removidos manualmente não são reativados pela sincronização
client/src/components/PCPLinkMubiSys.tsx  link da O.S. para a tela do MubiSys; resolve sob demanda o ID interno pela API quando o PCP ainda não o tem salvo
client/src/pages/financeiro/CaixaMubiSysMes.tsx  resumo mensal das baixas do ERP, com filtro por mes e classificacao bruta de centro/conta; nao substitui faturamento, conciliacao bancaria ou rateio gerencial
client/src/pages/financeiro/Financeiro.tsx e PainelDRE.tsx  diferenciam TL2 (resultado operacional) de TL3 (resultado final); campo historico lucroLiquido coincide com TL2 e nao deve ser somado como lucro final; DRE ausente fica sinalizada
client/src/pages/financeiro/FechamentoNovembro2026.tsx e RelatoriosOSAnteriores.tsx  exibem o acumulado TL3/fechamento e resultados por O.S. sem confundir margem de ordem com lucro liquido da empresa
server/integrations/mubisys-client.ts  serializa globalmente as requisições MubiSys no processo, repete falhas transitórias e inclui consulta somente de leitura a contas a pagar/receber, separando eventos de pagamento por data
server/
  routers.ts          appRouter raiz do tRPC — registra todos os sub-routers
                       `price.listModelCatalog`/`price.saveModelMapping` mantêm produtividade de solda e IDs de faixa por modelo nas tabelas antiga/nova (`price_table_model_mappings`).
  routers/             sub-routers por domínio (logistica.ts, admin.ts, ...)
                       pcp.ts controla ordens de produção, sincronização e reclassificação em lotes de O.S. com MubiSys, confirmação de Despachado restrita a Admin/Master e alertas de prazo; pcp-helpers.ts percorre itens e composições aninhadas, enquadra gabarito, solda, Laser Fibra e dobra de perfil, preserva ajustes manuais e calcula carga de solda quando o perímetro está disponível
                       nfCompra.ts atende a auditoria de custo de NF-e, memória de vínculos, comparação com cotações em PDF e sincronização do catálogo de matérias-primas do MubiSys;
                       compras.ts salva snapshots de cotações e PDFs de origem, compara propostas com ICMS estimado, emite ordens com comprador CNPJ/CPF, desconto total separado dos preços unitários, agrega descontos por responsável, permite aprovação opcional por limite, registra histórico comercial e recebimentos físicos, vincula NFs concluídas e apresenta indicadores de fornecedores, ranking de frete por kg, participação do frete no preço final da MP e cobertura de integração com o cadastro de fornecedores; ordens aceitam CIF sem tarifa/peso informados e registram o custo quando apurado na NF; cotações novas/localizadas sincronizam o cadastro sem contar compra até a NF; a leitura do PDF preserva o alinhamento das colunas para capturar IPI e pesos por produto; interface em comercial/ComprasGestao.tsx, editor em comercial/ComprasOrdemEdit.tsx, PDF em lib/ordemCompraPdf.ts, regras em shared/compras-cotacoes.ts e migrations 0147–0155; o rótulo genérico do MubiSys `Unidade/Gl/Lt/Kg` é normalizado como `UN` nesse fluxo; ver docs/compras-cotacoes-ordens.md. O painel compara preços de material na mesma unidade de consumo e só considera referências anteriores, válidas e com volume atendido; frete/impostos permanecem identificados e a conclusão exige revisão comercial.
                       na emissão de uma ordem com frete vazio, o editor assume CIF pendente; isso não equivale a frete grátis.
                       As ordens copiam para o PDF os tributos destacados por item (ICMS/IPI), os pesos unitário e total e o total exato da linha do fornecedor, quando informado; esse total prevalece sobre cálculos, e a simulação interna de ICMS não altera o documento comercial. Migration 0154 adiciona os campos fiscais e 0155 adiciona os pesos opcionais às linhas da cotação; ver docs/compras-cotacoes-ordens.md.
                       treinamento.ts controla catálogo, matérias, matrículas, aplicação de provas, materiais de apoio, geração de rascunhos a partir de POPs, formatos de questão, tentativas, resultados e ranking da Escola Corporativa; notas finais são normalizadas de 0 a 10, independentemente da quantidade de questões; avaliações são divididas em módulos sequenciais de até 10 questões, com retomada da tentativa aberta; a avaliação Closer cobre as 14 seções e os anexos A–F do POP, com matriz em `docs/escola-corporativa.md` e questões adicionais desde a migration `0120_closer_full_coverage`;
                       crmReferrals.ts atende a aba Indicações do CRM: carteira de empresas que compraram ou só cotaram no mês, cadastro MubiSys por cliente, pedidos, telefones indicados e conversões. A carteira mensal agrupa clientes por ID do MubiSys ou pela combinação de empresa e telefone normalizados, reúne os pedidos já registrados e prioriza a compra mais recente sobre as cotações do mês. O painel mostra volumes e taxas da carteira selecionada. Cada cliente exibe o total e a data mais recente de indicações registradas em qualquer mês, e novos pedidos ficam disponíveis após 30 dias da última indicação. Os roteiros de indicação são compartilhados e editáveis por admin e master na própria aba. Eles usam as faixas reservadas 21 a 25 de `crm_scripts`, com textos iniciais em `shared/crm-referral-scripts.ts`. O último vendedor é informativo e vem da cotação ou O.S. válida mais recente com vendedor no histórico do MubiSys, independentemente do mês filtrado. A migration 0160 adiciona a persistência e o ID de cliente ao histórico de O.S. O rastreio em crmReferralTracking.ts roda no processo Node em produção com intervalo de 72 horas e checkpoint no banco (ver docs/cron-qstash.md).
                       Em `CrmReferrals.tsx`, cada cliente tem a ação Registrar indicação, com nome e telefone do indicado. É possível registrar direto pela linha do cliente, e o cruzamento com o MubiSys acompanha cotação e compra pelo telefone sem sobrescrever o nome informado.
                       o simulacro do painel de alunos é somente client-side e nunca grava tentativas fictícias
                       custoLed.ts controla cadastro de tipos de LED e consumo/custo previsto versus efetivo por O.S.; produção e financeiro têm acesso padrão, editável pela matriz administrativa de permissões
  db/                  acesso a dados (Drizzle + pg puro via getPool()): db.ts, db-connection.ts,
                       db-helpers*.ts, pcp-helpers.ts (cruzamento das composições MubiSys/CPQ, setores manuais e cronograma PCP), storage.ts
  integrations/        clientes de APIs externas: mubisys-client.ts, mubisys-frete.ts,
                       opencnpj-client.ts (consulta de CNPJ, sem chave), wts-chat-client.ts (envio do template de marketing WTS.Chat para clientes de primeira compra) e whatsapp-number-check.ts (validação sem envio via ProxyBox opcional ou histórico de entregas/leitura das Campanhas); o relatório mensal persiste validação e controle SDR em `guia_fornecedores_relatorio_status`
  services/            lógica de domínio reutilizada por routers; manter funções
                       puras quando não precisarem de I/O:
                       inteligenciaClientes.ts (RFM/classificação/funil/previsão
                       comercial), marketingFinanceiroEstados.ts (cotações por UF da proposta e O.S./faturamento por UF
                       do pedido; Taxa Conv. Novos = pedidos ÷ cotações de clientes sem compra em meses anteriores,
                       excluindo overrides recorrentes; total e média por Estado; sem chave proposta→O.S.),
                       crmProbabilidadeModel.ts (score por proposta
                       (calibracao propria para cliente sem O.S. valida anterior: no minimo 100 previsoes temporais, 10 ganhos e 10 perdas; limite pela conversao do grupo +15 p.p., teto de 30%),
                       com regressão logística, calibração temporal, RFM, coorte,
                       idade CNPJ e região; teto individual pela conversão registrada +15 p.p. (0% limita a 15%); auditoria agregada das propostas e
                       de todas as O.S. no espelho em
                       server/scripts/auditar-probabilidade-crm.ts, ver
                       docs/crm-probabilidade-auto-calibracao.md),
                       crmProbabilidadePerformance.ts (métricas prospectivas
                       comparadas a desfechos explícitos, por período e segmento
                       incluindo região; snapshots imutáveis em
                       crm_probabilidade_previsoes),
                       pcpProcessTime.ts (lê tempos por unidade, equipe simultânea
                       e jornada líquida da Precificação para simulações do PCP,
                       sem retornar dados de remuneração),
                       qualificacaoLeadCnpj.ts (score de lead por CNPJ),
                       campanhasWhatsappIa.ts (qualificação e resumo de leads) e
                       campanhasWhatsappInboundBuffer.ts (filtro de bot e debounce de respostas) e
                       campanhaFilaWorker.ts (fila WhatsApp persistente por contato, controle de lotes,
                       reconciliação de status e pausa/retomada por QStash)
                       treinamentoPop.ts (leitura de PDFs, DOCX e TXT e OCR de PDFs escaneados sob demanda para criar rascunhos de treinamento)
                       nfCalculo.ts, nfXmlParser.ts, nfSugestaoVinculo.ts e nfCotacaoPdf.ts apoiam a auditoria de custos por NF-e (rateio de frete/ICMS, conversão de unidade, memória do vínculo e análise de cotação); a extração de cotação preserva as posições do texto do PDF para identificar impostos e pesos por coluna. nfSugestaoVinculo.ts deixa conversões UN → UN descritas como caixa/pacote pendentes de conteúdo, e ModalCalculadoraFator.tsx oferece menus editáveis KG/UN/ML/M²/LT, cálculos de pacote, bobina e líquidos, e fator com até 8 casas. A unidade original uCom continua preservada; a origem escolhida para o fator é persistida separadamente, com colunas nullable para compatibilidade com memórias e importações antigas. Na comparação de cotação PDF, a mesma calculadora converte o preço cotado por item para a unidade do MubiSys (ex.: R$/M² por chapa), e o fator e a fórmula ficam visíveis junto da diferença para o custo cadastrado.
                       (telefones das campanhas: `server/sync/clientes-mubisys.ts` espelha o cadastro
                       de clientes do MubiSys em `mubisys_clientes_cache`, atualizado sozinho ao abrir
                       o painel de Campanhas; 429 da API tem retentativa e o lote tem orçamento de 40s),
                       cpqPrecoAssistente.ts (sugestões GPT e recibos assinados
                       de aprovação humana de preço),
                       cpqFactibilidadeFabricacao.ts (fit-to-sheet, emendas e áreas SVG)
                       e cpqCoresMateriais.ts (CIEDE2000 e custeio por região de cor),
                       cpqRender3d.ts (resolve o spec 3D assinado a partir do orçamento) e
                       cpqRender3dImagem.ts (valida imagens de textura/preview pelos bytes),
                       estudioConfigCompartilhada.ts (preserva e versiona em separado as configurações JSONB do CPQ) e precificacaoCompartilhada.ts (valida o bloco compartilhado do painel Precificação),
                       nfeParser.ts (extração heurística dos campos da NF-e na primeira página do PDF, com validação do CNPJ e campos ausentes como nulos),
                       perfilEstoque.ts (ledger de estoque de perfis, sugestão em metros/kg,
                       horizonte de compra configurável por perfil, níveis mínimo/médio/ideal
                       (ponto médio = estoque mínimo + demanda do prazo de 1 mês do slitter), filtro
                       de compra crítica, catálogo sincronizado com o
                       MubiSys, contagem de múltiplas bobinas por câmera/diâmetros/peso/metros e
                       baixa idempotente pelas O.S. e BOM espelhada)
  routes/              rotas REST fora do tRPC: site-guia-fornecedores.ts (entrega a página do guia quando o host é acheigrafica.com), publico-guia-fornecedores.ts (API pública do guia, site
                       espelho: listagem pública, busca por CEP em raio de 300km com cálculo Haversine e fallback dos 2 mais próximos,
                       questionário público de enriquecimento de parceiros por token com logo, cidade, raio, estado ou Brasil, modalidade de instalação para coberturas ampliadas; o painel administrativo sincroniza sob demanda os telefones do cadastro MubiSys para corrigir perfis e links de WhatsApp; tabela municipios_brasil guarda 5.571 municipios com codigo IBGE, UF e coordenadas para buscas por CEP; produtos fabricados;
                       tabela `guia_fornecedores_questionarios` na migration 0116), campanhas-whatsapp-api.ts (webhooks e worker da fila com chave CAMPANHAS_API_KEY)
                       e price-table-api.ts (export somente-leitura da Tabela de Preços com chave
                       PRICE_TABLE_API_KEY, para o precificador automatizado externo),
                       estudio-cotacoes.ts (cotações do HTML estático do CPQ, snapshots comerciais imutáveis e vínculo posterior com OS MubiSys),
                       estudio-clientes.ts (cadastro e busca autenticados de clientes do CPQ),
                       estudio-kits.ts (composições de produto por modelo, compartilhadas no Postgres),
                       estudio-catalogo-mubisys.ts (catálogo local + sync da API oficial) e
                       estudio-mubisys-session.ts (sessão ERP opcional e sync de BOM autenticada) e
                       estudio-configuracoes.ts (configurações compartilhadas do CPQ),
                       precificacao.ts (serve a calculadora privada de tempos e processos; estado e permissões passam pelo tRPC),
                       estudio-nesting.ts (CRUD de chapas e execução local do Deepnest),
                       estudio-factibilidade.ts (validação geométrica e decisões de fabricação),
                       estudio-cores.ts (catálogo local, análise e aprovação de cores antes do nesting),
                       estudio-render3d.ts (spec 3D, aprovação, previews e perfis visuais PBR),
                       letra-caixa-redesenho.ts (reconstrução com até 2 referências extras da mesma logo, vetor e upload de imagens do CPQ)
  sync/                sincronização com o ERP: pcp-automatico.ts importa e reconcilia O.S. do MubiSys a cada 5 min, faz backfill histórico persistente com checkpoint mensal, move NF emitida para Despacho e registra progresso/falha segura; NFs com mais de 5 dias na implantação entram como já despachadas; scheduled-sync-os.ts,
                       scheduled-sync-os-handler.ts; o sync de O.S. também atualiza as
                       baixas do estoque de perfis e registra pendências de BOM/medidas;
                       scheduled-sync-historico.ts mantém historico_os/historico_orcamentos, e
                       backfill-historico-orcamentos.ts guarda as regras do backfill de orçamentos
                       antigos (`server/scripts/backfill-historico-orcamentos.ts`, ver docs/cron-qstash.md:
                       simula por padrão, grava só com `--confirmo-alvo`; o ERP não tem nada antes de 03/2023)
  utils/               helpers puros: date-utils.ts, transportadoras-completude.ts, os-valida.ts
                       (`isOsNormalDb`: regra única de "compra válida"; o número de compras do CRM e
                       das Propostas de Alto Valor conta só essas OS, e orçamento ganho só entra nos meses
                       sem OS sincronizada — `contarComprasPorCliente` em services/probabilidadeCompra.ts)
  scripts/             scripts operacionais do server (seeds e backfills de dados; gravações protegidas por alvo)
                       sincronizar-pintura-novo-cliente.ts usa a pág. 13 como referência e copia Galvanizado/PVC para a pág. 3, preservando IDs; simula por padrão e pode restaurar a referência pelo histórico
  __tests__/           testes do server (*.test.ts)
  _core/               infra do server: auth.ts (Better Auth), context.ts/trpc.ts
                       (contexto e middlewares tRPC), vite dev middleware
shared/               tipos e constantes usados por client e server
drizzle/              schema.ts + migrations (numeradas, geradas por drizzle-kit)
scripts/              scripts de seed/importação reutilizáveis (rodar com `node scripts/x.mjs`)
                       — scripts de migração/ajuste pontuais já aplicados foram removidos;
                       só ficou o que serve pra popular um banco novo
docs/                 documentação viva + docs/archive (ver abaixo)
artifacts/            relatórios locais gerados para análise/consulta; não entram no build do app
```

Import aliases (`vite.config.ts` / `tsconfig.json`): `@/` → `client/src/`,
`@shared/` → `shared/`.

## Convenções do client (`client/src/pages`)

Fruto da sprint de refatoração de `pages/` — reaproveite estes componentes
em vez de reescrever o padrão:

- Tabela de dados usa `@/components/ui/table` — **não** escreva `<table>` na
  mão. Exceção: HTML montado em string para exportação (Excel/impressão).
- Cabeçalho de página usa `@/components/PageHeader`.
- Card de indicador usa `@/components/KpiCard`.
- Tooltip de gráfico recharts usa `@/components/ChartTooltip`.
- Formatação de moeda/número/data/percentual vem de `@/lib/format` — não
  crie `toLocaleString` inline nem formatador local.
- Cor de série de gráfico vem de `@/lib/chartColors` (`chartColor(i)` para
  categórica, `STATUS_COLORS` para semântica).
- Estados de carregando e vazio usam `@/components/ui/spinner` e
  `@/components/ui/empty`.
- Tabela de Preços > Pág. 4 (Fontes Chaveadas), compartilhada pelas abas Clientes Antigos e Novo Cliente, tem a **Calculadora de fontes**: o vendedor escolhe até dois LEDs (fitas 12/24 V e módulos) e suas quantidades, usando as mesmas tabelas da página, com os nomes editados. Cargas da mesma tensão são somadas; tensões diferentes geram circuitos e resultados separados, e cada LED usa exclusivamente fontes da própria tensão. Os módulos IP68 24 V e 7025 12 V usam 1,7 W por módulo. As tabelas de fontes blindadas 24 V para módulos e para a Fita LED 3030s de 17 W/m têm modelos de 2,5/5/6/15/25/30 A, sem preços visíveis e sem observações de kit. Para módulos e fitas 24 V, a calculadora mostra numa única janela as opções chaveada e blindada para a mesma carga e compara o total pelos preços de venda direta (`valor_preco_final`) sincronizados do MubiSys. A lógica pura de `shared/led-fontes-calculo.ts` (testes em
  `server/__tests__/led-fontes-calculo.test.ts`) enumera as combinações de até dez fontes, escolhe primeiro o menor valor de venda direta e desempata por menos fontes e menor potência instalada; todas trabalham até 85%, com uma única fonte autorizada a chegar a 92%. Preço ausente impede afirmar que a combinação é a mais barata e aciona o fallback operacional por menos fontes. As chaveadas 24 V de 30/50 A usam as faixas por demanda registradas em `server/services/ledPowerSources.ts`; as chaveadas 12 V (IDs 1015/1017/1018/1020) também retornam preço final zero na API, mas suas faixas ainda precisam ser transcritas do MubiSys. O consumo vem de
  `LedModuleTable.wattsPerModule` ou `LedTapeTable.wattsPerMeter` (`server/services/ledPowerSources.ts`), não do texto do subtítulo.
- Tabela de Preços > Pág. 3 e 13: as tabelas de **Serviço de Pintura Galvanizado** e **Serviço de Pintura PVC** recebem o ajuste de -3,5 pontos percentuais por `shared/price-table-pintura.ts`, de forma idempotente, compartilhada pela tela, exportação e dados de margem do CPQ. Galvanizado também mostra `Branco + Colorido` como Tinta Branca -3 p.p.; se não houver coluna Tinta Branca, usa 1 cor -8 p.p. (1 cor -5 p.p. para branco e mais -3 p.p.). Salvar a seção pelo editor persiste o conteúdo ajustado no histórico normal da Tabela de Preços.
- Em Pintura Galvanizado e PVC, a Tabela de Preços também exibe uma referência Frontlight, para peças maiores que 60 cm, calculada para preço de pintura 20% menor: converte a margem bruta pela fórmula do preço `custo / (1 - margem)`. Margens equivalentes negativas aparecem em vermelho com aviso para revisão. Os cabeçalhos e a exportação lembram cobrar o adicional MubiSys para letras abaixo de 11 cm no Galvanizado (`Adicional Pintura - Por Objeto - Galvanizado menor que 11cm`) e abaixo de 15 cm no PVC (`Adicional Pintura - Por Objeto - PVC Menor que 15cm`).
- Na Tabela de Preços, o botão de copiar em valores monetários entrega os dígitos esperados por uma máscara `0,00` (por exemplo, `R$ 31,00` vira `3100`); percentuais copiam somente os algarismos do percentual. O fallback de clipboard informa quando o navegador recusa a cópia.
- Resultado que o vendedor mostra ao cliente (simuladores de cartão e de boletos, Tabela de Preços > Pág. 6) ganha
  `@/components/BotaoCopiarImagem`: desenha um PNG em canvas (`@/lib/imagemCopia`) e o coloca na área de transferência (sem
  permissão do navegador, baixa o arquivo). Não use `html2canvas` para isso — ele não lê as cores `oklch()` do Tailwind 4.

## Autoria de provas da Escola Corporativa

Ao criar ou revisar provas, use a skill global `$escola-corporativa-provas`. As alternativas devem ser próprias de cada questão, claras e plausíveis; não deixe o gabarito óbvio por repetição de palavras, opções absurdas ou eliminação simples. Em `multiple_select`, misture corretas e erradas e inclua distratores plausíveis para exigir atenção a cada afirmação. Em questões `matching`, o servidor exige pelo menos duas opções extras além de uma resposta para cada item da esquerda, e rejeita textos genéricos ou repetidos na mesma questão ou entre questões de associação da prova. Crie distratores específicos do conteúdo e mantenha uma única associação correta por item.

O editor de avaliações permite alterar perguntas e seus gabaritos visualmente, além da edição avançada em JSON. Cada pergunta pode ser refeita com IA mantendo seu tipo; a resposta da IA é uma prévia não persistida e precisa ser revisada antes de salvar uma nova versão da avaliação. Ao mudar o tipo ou a estrutura de uma questão, valide o gabarito pelo formato correspondente antes de salvar.

Quando a questão trouxer várias afirmações para o aluno julgar uma a uma, use `yes_no_matrix`: cada frase recebe uma resposta Sim/Não e cada acerto soma uma parte igual dos pontos. Reserve `multiple_select` para tarefas em que o aluno escolhe várias opções como um conjunto, sem julgar cada frase com Sim/Não.

## Testes

`yarn test:safety` roda os testes unitários das proteções e regressões puras do score e do painel de desempenho do CRM, sem conexão ao banco.
`yarn test` roda a suíte completa em `server/**/*.test.ts`, mas exige
`TEST_DATABASE_URL` apontando para `localhost`, `127.0.0.1` ou `::1` e um nome
de banco contendo `_ci`, `_test` ou `_tests`. O runner injeta essa URL como
`DATABASE_URL` e ativa o adapter PostgreSQL nativo nesse processo. Não execute a
suíte completa com `vitest run` direto, pois isso ignora o wrapper e sua guarda.
Não use um banco de produção para testes.
Os testes com banco usam fixtures SQL reais e devem rodar apenas num banco
descartável isolado, como o serviço Postgres do workflow de qualidade.
`yarn test:e2e:school` valida no Chromium a matrícula, o bloqueio pré-matrícula,
o início e retomada de provas, a aplicação formal e o painel/ranking da Escola.
O comando inicia a aplicação via Vite/Express e só aceita `TEST_DATABASE_URL`
local; `yarn e2e:seed` também exige que `DATABASE_URL` seja o mesmo banco
descartável. O workflow `Quality` executa essa suíte em um serviço Postgres CI.
`yarn test:e2e:marketing` valida os indicadores separados de Novos e Reativados
com dados sintéticos servidos por uma fixture Vite local, sem conexão ao banco.
`yarn test:e2e:roi` compila o cliente e abre Performance Comercial
com dados simulados e verifica o filtro do ROI, as tabelas estaduais e mensais
e a competência de lançamento do CAC em intervalos que atravessam a virada do ano.
`yarn test:e2e:campanhas` valida revisão, calendário e pausa/retomada da fila WhatsApp
com dados fictícios servidos por uma fixture Vite local, sem conexão ao banco ou à WTS.Chat.

## docs/ — quais valem como fonte de verdade

- **Vendas/ABC do MubiSys na Tabela de Preços (07/10/2026):** `server/services/mubisysVendas.ts` sincroniza OS faturadas por mês ao abrir a calculadora, com TTL de 6 h, grava as linhas em `mubisys_vendas_itens`, status em `mubisys_vendas_sync_status` e ABC em `abc_cache`; `server/services/priceTableImpact.ts` cruza snapshots do histórico com vendas pelos IDs de produtos e modelos afiliados. Migrações `0099_precos_vendas_mubisys` e `0100_afiliacao_blocos_tabela_preco` criam tabelas de vendas, pareamento, afiliações e histórico; `0101_afiliacao_modelos_faixa_preco` permite afiliar o produto inteiro ou modelos específicos (`null` significa todos). A edição pode começar em qualquer uma das tabelas e é espelhada no bloco pareado. Sincronização externa de setembro e outubro/2026 foi validada; token MubiSys ainda é renovação manual. Detalhes em `docs/integracao-mubisys.md`.
- **Painéis de preço e metas (07/10/2026):** `server/services/priceTableRevenueAnalysis.ts` fornece `price.getRevenueAnalysis` (protegido por login) para o dashboard da Tabela de Preços e o painel Previsões. Reutiliza metas comerciais (fallback explícito à meta operacional), vendas/ABC MubiSys, pareamento e afiliações cadastradas e snapshots de cotação com OS; o detalhe de faixa exibe margem atual e preço/margem observados quando o snapshot vincula a OS àquela faixa. Receita de venda sem faixa permanece no nível produto/modelo; o painel expõe cobertura, lacunas de afiliação, categorias e limitações de previsão/causalidade. Componente compartilhado: `client/src/components/PriceRevenueDashboard.tsx`.
- **Desempenho de probabilidade no CRM (13/11/2026):** `client/src/pages/comercial/CrmProbabilityPerformance.tsx` e `crm.getDesempenhoProbabilidade` comparam snapshots prospectivos de `crm_probabilidade_previsoes` a desfechos explícitos do espelho `historico_orcamentos`; propostas abertas ou sem sincronização ficam pendentes, sem serem rotuladas como perda. Os snapshots registram região; o painel apresenta conversão histórica por região e cobertura/distribuição de compras válidas de todas as O.S. sincronizadas. Não existe vínculo MubiSys nesta base entre o número de O.S. e o número exato do orçamento, então O.S. são sinais do cliente e não rótulos de propostas individuais. Migration `0117_gigantic_mordo`; detalhe funcional em `docs/crm-painel-desempenho-probabilidade.md`.
- **Campanhas WhatsApp via WTS.Chat / Ceci.Chat (atualizado 20/10/2026):** cada campanha guarda o **ID do template aprovado pela Meta** (`campanhas_whatsapp.wts_template_id`, migration `0105`, campo em Editar campanha); em Ver contatos, `campanhasWhatsapp.dispararWts` envia o template aos contatos prontos (até 100 por clique) diretamente pelo canal oficial do WhatsApp e registra o disparo no Radrasis (cadência, quarentena e histórico centralizados no Radrasys, usando a Ceci apenas para envio). **Envio é sequencial, 1 contato por vez com intervalo de 1,2 s** (`INTERVALO_DISPARO_WTS_MS`), não em paralelo: achado em teste real (16/10/2026) — disparo com 8 chamadas simultâneas era aceito pela Ceci (HTTP 200/`QUEUED`/`READ`) mas **não chegava** ao WhatsApp do destinatário (confirmado com número novo, sem conversa prévia); o mesmo número recebeu na hora quando enviado isolado pela API ou manualmente pela tela da Ceci. Durante o disparo, as telas de envio exibem cronômetro em tempo real (segundos decorridos), tempo estimado e barra de progresso suave, orientando o usuário sobre o ritmo seguro. **O status HTTP 200/`QUEUED`/`READ` do endpoint não garante entrega** — só a confirmação no aparelho do destinatário prova. As respostas dos clientes chegam normalmente no atendimento da Ceci.Chat. A janela também permite testar o template em um telefone digitado (`campanhasWhatsapp.testarNumeroWts`): envia só para esse número e não registra disparo nem altera cadência/quarentena/histórico. Gatilho de venda ainda é manual. O upload de listas aceita CSV/XLSX/XLS/XML e se ajusta sozinho (`shared/lista-contatos.ts`), e `normalizarTelefone` insere o 9º dígito em celulares de 8 dígitos para compatibilidade com a Meta/WhatsApp. `server/integrations/wts-chat-client.ts` envia um objeto `PublicReqSendTemplateSingleDTO` na raiz do JSON para `POST /chat/v1/send/template` em `api.app.ceci.chat`, com `to`, `from` (telefone canal `5511942666377`), `templateId`, `parameters` como objeto quando o template tiver variáveis, `senderId` UUID novo por mensagem (identificador de rastreamento do sistema chamador) e `channelId` fixo do canal físico da Ceci (`b13d2257-af6d-4cbb-a4fd-fa73069ae863`). Para consultar até dez mensagens aceitas, prioriza o `statusUrl` devolvido no aceite (`/v1/send/message/{id}`) e usa `GET /chat/v1/message/{id}/status` como alternativa. Configure `WTS_CHAT_AUTHORIZATION` como segredo no servidor (`WTS_CHAT_TEMPLATE_ID` não é mais lido). **"Ver envios" no Histórico (migration `0115`, tabela `campanhas_whatsapp_disparo_itens`):** cada disparo pode ter a lista detalhada de contatos com status individual — `dispararWts` grava sozinho (origem "auto", com o `wts_mensagem_id` do aceite); disparos antigos/upload/webhook recuperam a lista automaticamente de `campanhas_whatsapp_contatos_historico` cruzada com o cadastro de clientes/OS, ou preenchida pela **lista manual** (`salvarItensDisparoManual`, dentro do próprio diálogo "Ver envios": cola `telefone`, `telefone, nome` ou `telefone, nome, idDaMensagem`). Status é consultado **só sob demanda** (botão "Atualizar status", nunca ao abrir a lista) por `atualizarStatusItensDisparo`, que tenta `GET /chat/v1/send/message/{id}` (WTS e Ceci) além da `statusUrl`/rota documentada já existentes. `classificarStatusWts` (`shared/campanhas-whatsapp.ts`) resume READ/DELIVERED/SENT/QUEUED/.../FAILED em 5 classes (lido/entregue/na_fila/falha/sem_consulta), reaproveitada no resumo em badges e na amostra pós-disparo. Detalhes em `docs/campanhas-whatsapp.md`.
- `docs/migracao-postgres-better-auth.md` — plano ativo da migração
  MySQL→Postgres/Better Auth (ver aviso no topo deste arquivo). **O doc mais
  importante pra entender o estado real do banco/auth agora.**
- `docs/campanhas-whatsapp.md` — módulo Campanhas WhatsApp (aba ao lado de ROI Marketing): regras de
  cadência/quarentena/pós-venda, modelo de dados e contrato dos webhooks REST.
- `docs/guia-fornecedores-whatsapp.md` — vendedor da O.S. mais recente, evidência de WhatsApp via ProxyBox/histórico das Campanhas e controle SDR do relatório mensal.
- `docs/protecao-ambientes-banco-publicacao.md` — documentação arquivada,
  mantida só como histórico; não seguir os procedimentos de publicação ali descritos.
- `docs/sprint-migracao-vercel/` — histórico de quando o app rodou na Vercel
  (abandonada em 10/12/2026, hoje é Coolify). Nada ali vale mais. Use o fluxo
  deste `AGENTS.md`.
- `docs/escola-corporativa.md` — modelo de conteúdo, modos de avaliação,
  pontuação, permissões e formato de questões da Escola Corporativa.
- `docs/cpq-cores-materiais-pre-nesting.md` — análise, aprovação e custo de cores do CPQ antes do nesting.
- `docs/webdev-template-guide.md` — guia original do template Manus
  webdev fullstack. Descreve o template genérico (MySQL, só OAuth) — várias
  partes já não valem pra este repo, ver aviso na seção "O que é este
  projeto" acima.
- `docs/sprint-saida-forge/` — **sprint concluída**: tirou a dependência do
  Forge (Manus) e do Gemini do repo (LLM na OpenAI, storage no UploadThing,
  notificação via alertas do próprio app, extração de texto sem LLM, e
  limpeza final dos módulos/envs/config residuais). **Formato diferente dos
  outros docs de sprint: é uma pasta, com `README.md` (contexto + decisões)
  e um arquivo por fase, cada fase concluída movida pra
  `docs/sprint-saida-forge/complete/`.** Mantida como histórico — não é mais
  plano ativo.
- `docs/base-conhecimento-*.md`, `docs/tabela-precos-conteudo.md` —
  conteúdo/dados de negócio usados para popular features específicas (base
  de conhecimento do chat, tabela de preços), não documentação de
  arquitetura.
- `docs/archive/` — histórico, nunca fonte de verdade (ver seção abaixo).

## docs/archive/

Este projeto foi reorganizado a partir de dois estados divergentes: um
export em zip do Manus (já extraído — o zip original foi descartado por
ser redundante) e ~50 arquivos soltos na raiz do repo que representavam
edições feitas depois desse export. Onde os dois lados divergiam de verdade, a versão mais
recente (a solta) venceu; a versão do zip que perdeu ficou arquivada em
`docs/archive/versoes-divergentes/*.zip-snapshot.*` só para referência —
não são mais usadas pelo app.

`docs/archive/anexos/` tem PDFs, screenshots (`pasted_file_*.png`) e
relatórios de diagnóstico (`.md`) que eram anexos de conversas, sem valor
de código — mantidos só como histórico.

**Não use nada dentro de `docs/archive/` como fonte de verdade.** Se
precisar investigar uma decisão antiga, é aí que está, mas o código ativo
é sempre o que está fora dessa pasta.

## Pontas soltas conhecidas (não introduzidas por esta reorganização)

- `docs/archive/versoes-divergentes/0003_aromatic_lilith.sql` é uma migration
  órfã (o número 0003 colide com uma migration já existente na sequência
  do Drizzle). Não aplique sem antes conferir contra `drizzle/schema.ts`.
- `npx tsc --noEmit` (rode assim, não `yarn check` — esse é o comando nativo
  do Yarn pra checar o lockfile, não o script `check` do `package.json`) não
  acusa erros de tipo (checado na Fase 6 do `docs/sprint-mubisys/`, 17/08/2026).
  Os protótipos mortos citados em versões anteriores desta nota
  (`server/sync/heartbeat-sync-erp.ts`, `server/routers/logistica-refactor.ts`)
  não existem mais no repo.
- **Testes que já falham na `main` (conferido em 07/10/2026, sem relação com o 3D):** `cpq-aro-faixa-rota`, `cpq-solda-produtividade-db`,
  `produtividade-solda-db` e `produtividades-relacionadas-kit` — dependem do catálogo do MubiSys no banco de teste (erros como "matéria-prima
  … fora da listagem" / "não está no catálogo"). O resto da suíte passa; `kanban-5-estagios` e `trpc-body-limit` podem estourar timeout se a
  suíte inteira rodar sob carga e passam rodando sozinhos.
- **Espelho BOM MubiSys → Radrasys (migrations `0096`/`0097`):** a API pública fornece
  produtos, modelos, variações, matérias-primas e custos via `Access-Token`, mas não publica a
  composição produto↔matéria-prima (verificado em `produto/{id}` e `materia-prima/{id}`). A BOM
  pode vir do importador CSV/XLS/XLSX/JSON ou do conector autenticado opcional do CPQ.
  O formulário usa código da empresa, usuário e senha somente durante o login; a senha não é
  persistida nem registrada em log. A sessão do ERP fica cifrada com AES-256-GCM em cookie
  `HttpOnly`, `SameSite=Lax`, `Secure` em produção, vinculada ao usuário Radrasys e válida por até
  um ano sem uso, renovada em cada acesso ao Radrasys enquanto o MubiSys aceitar a sessão; respostas 401/403 encerram a conexão.
  O login limita cinco tentativas por minuto por usuário e restringe redirecionamentos
  ao domínio MubiSys.
  A extração consulta o AJAX interno `index.php?modulo=matModelos&acao=cadastrados`, que não é
  uma API oficial e pode mudar. O parser captura modelo/variação, matérias-primas, perfil,
  unidade, quantidade, medidas, acabamentos adjuntos, equipamentos, custos e horas. A resposta é
  limitada a 8 MB. Payload desconhecido, vínculo de acabamento/equipamento sem ID/nome ou ficha
  sem linhas reconhecíveis falha sem gravação parcial; CSV/JSON permanece como alternativa. A
  rota `/api/letra-caixa/mubisys/composicoes/sincronizar` exige gestor/admin/master porque
  atualiza o espelho global; login/conexão é por navegador. Não há gravação no MubiSys.
  **Limitação verificada em 07/10/2026:** teste somente de leitura autenticou no MubiSys,
  mas a rota interna de ficha técnica respondeu HTTP 500 sem conteúdo; nenhuma BOM foi
  importada. O espelho tinha 360 matérias-primas, 71 produtos, 642 variações e zero linhas de
  BOM; o modelo Frontlight de Iluminação LED tinha seis variações, também sem composição.
  Não interpretar 5xx como sessão expirada nem insistir em tentativas ou contornar proteções
  do ERP. O espelho continua dependendo de uma resposta válida da rota ou do arquivo exportado
  pelo MubiSys via CSV/XLS/XLSX/JSON; solicitar suporte ao fornecedor para corrigir a rota
  antes de prometer sincronização automática. O Access-Token configurado indicava expiração em
  12/09/2026, embora a API ainda o aceitasse em 07/10/2026; renová-lo antes de depender dele.
  O catálogo oficial é espelhado em `materias_primas` e `mubisys_variacoes`;
  `composicoes_variacoes` guarda SKU/ID da variação, SKU/ID do insumo, quantidade, unidade,
  perfil original e fórmula equivalente. `mubisys_espelho_sync_status` registra atualização e
  importação. O primeiro acesso inicializa o cache pela API oficial; atualizações usam TTL de
  6 horas (stale-while-revalidate) e ação autenticada no CPQ, não cron quando a aplicação está
  fechada.
  O importador em lote aceita até 4 MB e fica limitado a gestor/admin/master. Valida o arquivo
  inteiro e substitui transacionalmente as fichas apenas dos modelos/variações presentes nele;
  SKU/ID ambíguo, quantidade inválida, perfil desconhecido ou adjunto incompleto cancela o lote
  sem gravação parcial. Perfis mantêm o texto de origem e são traduzidos para `area`, `areaTotal`,
  `areaGeral`, `perimExt`, `perimTotal` ou `fixo`. A migration `0097` guarda acabamentos
  (`acabamentos`, `composicao_item_acabamentos`) e equipamentos
  (`equipamentos`, `composicao_item_equipamentos`) por linha da BOM. `cpqComposicao.ts` calcula
  nesting, acabamentos e horas no servidor; análise, aprovação e emissão recalculam a BOM
  espelhada e recusam snapshot divergente ou com custos/medidas pendentes.
  O catálogo do CPQ (`/api/letra-caixa/catalogo`) lê somente o espelho local e
  combina no orçamento as linhas comuns do modelo com as linhas das variações
  selecionadas. Preço/custo de materiais, nesting, factibilidade, produtos e
  propostas consultam o mesmo espelho; nesting recebe dados locais de custo e
  dimensões técnicas, sem bloquear cálculos por uma requisição ao ERP. Custo
  ausente ou fórmula sem medida continua sendo pendência visível, não zero.
  O módulo **Produtos** (`client/src/pages/comercial/Produtos.tsx`,
  `server/routers/produtos.ts`, tabelas `produtos`/
  `produto_composicao_materiais`/`produto_kit_itens`) também importa do espelho,
  mostra o perfil original e a fórmula e permite revisar quantidade/unidade.
  O CPQ Letreiros Express usa diretamente as fichas locais por variação, sem
  exigir copiar cada ficha para o kit comercial manualmente. Em Administração
  > Produtos, a aba
  Matérias-primas classifica o catálogo em categorias locais editáveis
  (Iluminação, Chapas, Insumos Gerais, Elétrica, Insumos Solda e, desde 06/10/2026 — migration `0093`, só um seed idempotente —, **Produtividade para soldar**, a mão de obra de solda: sem dados técnicos de chapa/bobina/perfil, e a classificação de material, tipo de solda e tamanho continua decidida pelo nome da matéria-prima, não pela categoria). Elas e os
  dados técnicos ficam nas tabelas `materia_prima_categorias` e
  `materia_prima_cadastros`; nomes, custos e unidades continuam vindo do
  MubiSys, que não oferece gravação pública para esses campos. Marcar uma
  categoria com `usa_dados_chapa` exige espessura, densidade e pelo menos um
  tamanho ativo, salvo como formato em `estudio_chapas` e normalizado para
  orientação horizontal. Categorias de perfil (migrations `0079` e `0081`) abrem altura, largura, espessura, comprimento e densidade, sem formatos; a densidade é digitada em g/cm³ e gravada em kg/m³ (×1000), e matérias-primas fora de chapa/perfil têm `peso_especifico_kg` (kg por unidade de consumo), base do cálculo de peso do letreiro, implementado no fim do orçamento do CPQ (`blocoPesoReal`, uso interno; chapa = área líquida × espessura × densidade, perfil = tubo oco, cantoneira (L) ou barra maciça conforme `perfil_formato`, migration `0084` (padrão tubo; a barra dispensa espessura), demais = quantidade × peso específico; itens sem dado ficam destacados). Espessura é digitada em mm ou µm e gravada em mm; bobina tem só altura (largura do rolo) e espessura. Gestor, admin e master podem editar categorias e
  especificações. **Produtividade (pedido de 05/10/2026):** matérias-primas cujo nome contém "produtividade"
  (exceto "Produtividade Geral …", ex.: #4373 Hora; 42 no catálogo de 05/10/2026) ganham no diálogo de edição uma
  subclassificação interna, independente da categoria: até 3 tipos de solda (barra roscada, patinha para LED,
  chapinha dupla-face, orelhinha, sem fixação — esta não combina com as outras), o tamanho (menor que 8 cm, entre 8 e 11 cm e/ou maior que 11 cm) e os
  materiais a que a solda se aplica (inox, galvanizado, latão, acrílico, alumínio; multisseleção sem limite).
  **Cada um dos três grupos aceita mais de uma marcação** (tipo de solda até 3; material e tamanho sem limite): uma produtividade
  que serve a mais de uma faixa recebe todas as marcações correspondentes; o motor considera cada faixa marcada (pontua menos que a
  marca exata de uma faixa). Valores legados `ate_11cm` são interpretados como menor que 8 cm e entre 8 e 11 cm, até revisão manual.
  Ficam em `materia_prima_cadastros.produtividade_tipos_solda` (`text[]`), `produtividade_tamanhos` (`text[]`, migration `0092`; substitui `produtividade_tamanho` da migration `0089`, cujos valores a 0092 copiou) e
  `produtividade_materiais` (`text[]`, migration `0090`). A coluna antiga `produtividade_tamanho` continua no banco e no
  `schema.ts` só como **legado** (nada a lê nem grava); remova-a numa migration futura, depois que nenhum deploy anterior a use;
  regras e rótulos em `shared/produtividade-solda.ts`; o servidor valida e decide pelo nome vindo do catálogo
  (`ehMateriaProdutividade`), ignorando o que vier para as demais. A página 5 da Tabela de Preços, Produtividades de solda, consulta o catálogo do MubiSys e permite filtrar e editar classificações de
  material, tipo de solda e tamanho. A classificação é manual (não deduzida do texto do nome); nenhum cálculo de custo ou
  preço lê esses campos ainda. **Estilo do letreiro (pedido de 06/10/2026, migration `0095`):** quatro grupos a mais, também
  de marcação múltipla — categoria (Frontlight ou Tradicionais), aro (normal ou recuado; só existe junto de Frontlight, e o servidor
  recusa aro sem ele), formato (cursiva ou tradicional) e fundo (com ou sem fundo) —, em `materia_prima_cadastros.produtividade_categorias`,
  `produtividade_aros`, `produtividade_formatos` e `produtividade_fundos` (`text[]`). Filtros (o de aro só aparece com Frontlight
  escolhido), coluna "Estilo" e edição estão na página 5 da Tabela de Preços e no cadastro de Produtos > Matérias-primas; os campos são
  opcionais no `salvar`/`produtividadeClassificacaoSalvar` (tela antiga que não os envia não apaga o que está marcado). O motor de
  escolha de solda do CPQ **ainda não lê** esses quatro grupos (continua usando o nome/título para cursivo, aro recuado e frontlight): ligá-los
  ao `sugerirProdutividades` é o passo seguinte. **Produtividades relacionadas ao produto (pedido de 06/10/2026):** no editor de produto do
  CPQ (Administração > Produtos & kits), todo produto de categoria **Letreiros** tem a lista fechada "Produtividades de solda
  relacionadas", com marcação múltipla, filtro (nome, #código, tipo de solda, tamanho, material) e a classificação de cada
  produtividade. Os IDs ficam em `estudio_kits.dadosJson.produtividadesRelacionadas` (JSON, sem migration; salvo pela gravação
  automática do kit). O servidor (`server/routes/estudio-kits.ts`) só aceita a lista em produto de categoria Letreiros, sem
  repetidos, e só IDs que sejam produtividade no catálogo do MubiSys (`ehMateriaProdutividade`; o catálogo só é consultado
  para IDs recém-adicionados, e sem MubiSys a gravação com IDs novos responde 503). Trocar a categoria para fora de Letreiros pede
  confirmação e apaga a lista. A rota `GET /api/letra-caixa/materias-cadastro` devolve `produtividade` (tipos, tamanhos,
  materiais) por matéria-prima para o HTML mostrar os chips; as regras do HTML repetem as de `shared/produtividade-solda.ts`.
  O motor de escolha automática de solda lê esta lista como conjunto de candidatas. As condições comerciais armazenadas historicamente na página 5 são apresentadas na página 6; os registros do banco não são migrados. O PDF da tabela inclui a página 5 com custos atuais do MubiSys. O CPQ permite selecionar várias
  variações do modelo e soma a composição comum às linhas específicas
  escolhidas; salva as medidas do nesting e os materiais calculados no
  snapshot da cotação. Comercial > Propostas pode importar medidas de uma
  cotação salva no CPQ, permite ajustá-las manualmente, combinar
  variações e excluir materiais da composição daquele item.
  A BOM é importada por CSV/XLSX validado; o campo `produtos.idPrecificacao`
  referencia um `id` de linha/regra da Tabela de Preços (ver
  `shared/price-table.ts`) só por número — não há resolução automática de
  qual coluna/faixa de valor usar ainda.
- **Aparência de matérias-primas para renderização 3D (pedido de 06/10/2026; migration `0094`):** em Administração > Produtos > Matérias-primas, cada item pode informar cor (HEX/descrição), textura (imagem de referência enviada ao UploadThing e descrição para IA) ou deixar a aparência sem informação, além de opacidade/translucidez/transparência e transmissão de luz. A foto é referência visual, não mapa PBR calibrado. A rota autenticada `POST /api/letra-caixa/materias-aparencia` aceita `{ materiaPrimaIds }` (até 300) e devolve um registro por ID, inclusive sem cadastro local (`cadastroDisponivel: false`), com aparência e cores/transparências de formatos de chapa; não retorna custos. `GET /api/letra-caixa/materias-cadastro` também inclui `aparencia`. O servidor aceita URLs de imagem apenas do UploadThing.
- **Módulo Proposta (cotação) é diferente de `crm_propostas`.** A tabela
  `crm_propostas` no schema é órfã — nenhum router lê/escreve nela; o "CRM
  de Propostas" (`client/src/pages/comercial/CRM.tsx`,
  `server/routers/crm.ts`) na verdade lê orçamentos ao vivo do MubiSys (sem
  lista de itens, só um `valor` total). O módulo **Propostas** novo
  (`client/src/pages/comercial/Propostas.tsx`,
  `server/routers/propostas.ts`, tabelas `propostas`/`proposta_itens`/
  `configuracoes_comerciais`) é outra coisa: uma cotação montada a partir do
  catálogo de Produtos, com link público (token em `propostas.token`, sem
  login) pro cliente ver, ligar/desligar item pra simular o valor (escolha
  persiste) e baixar PDF — decisão do usuário 28/09/2026. `precoUnitario`
  em `proposta_itens` é um snapshot manual (não recalcula automaticamente
  se o produto mudar depois — a margem da Tabela de Preços não é resolvida
  automaticamente, ver ponta solta do módulo Produtos acima).
  Cada linha de `proposta_itens` também tem `descricao`, texto livre por
  produto preenchido pelo vendedor, exibido no link público e no PDF.
  `proposta_itens.configuracaoJson` guarda, por item, as variações marcadas,
  o nesting de origem, suas medidas ajustáveis e as matérias-primas com
  fórmula, quantidade e custo calculados. Propostas importa nestings entre as
  cotações salvas do CPQ; o link público mostra os nomes das variações,
  sem revelar custos ou a composição interna.
  Produtos da mesma cotação podem ser associados por `grupoId` e ganhar uma
  `grupoDescricao` compartilhada: o cálculo interno mantém os componentes
  separados, enquanto o link público e o PDF mostram um único conjunto com
  valor agregado; o cliente ativa/desativa o conjunto inteiro.
  **Exceções abaixo do piso técnico**: o formulário consulta `precoPiso`
  antes de adicionar o item e abre a alçada quando o preço fica abaixo do
  cálculo do servidor. Só gestor, admin e master podem informar justificativa
  com pelo menos 10 caracteres. `itemAdicionar` e `itemAtualizar` recalculam
  o preço no servidor, emitem recibo assinado e gravam item e auditoria na
  mesma transação. A tabela `propostas_excecoes_margem` não tem operações de
  edição/exclusão; sua migration também bloqueia `UPDATE`, `DELETE` e
  `TRUNCATE` no banco.
  **Padrão de rota pública**: diferente do site do Guia de
  Fornecedores (página estática + REST fora do tRPC, ver "Site público do
  Guia de Fornecedores" abaixo), a Proposta pública é
  servida pelo mesmo app React — usa `publicProcedure` do tRPC direto
  (`server/routers/propostas.ts`, sub-router `publico`) e a rota
  `/proposta/:token` tem um bypass dedicado no `AuthGate`
  (`client/src/App.tsx`), sem exigir sessão. Reaproveitar esse padrão
  (`publicProcedure` + bypass no `AuthGate`) para qualquer link público
  futuro dentro do próprio app — só usar o padrão do Guia de Fornecedores
  (página estática num domínio próprio) quando for de fato outro domínio. Exceção
  específica: o HTML estático do CPQ Letreiros Express não usa React/tRPC;
  suas cotações concluídas usam `/api/letra-caixa/cotacoes` no mesmo host,
  com sessão para criar/listar e token público para abrir a cotação e enviar
  a resposta do cliente. A cotação guarda o WhatsApp configurado para o
  vendedor; ao escolher uma reação, o link público abre `wa.me` com a resposta
  e o número da cotação preenchidos, sem enviar a mensagem automaticamente.
  No editor de kit (Administração > Produtos), as variações ativas do modelo vêm do MubiSys
  (`modelos[].variacoes[]`) e cada linha tem "Vale para" (`variacaoModeloId`, vazio = comum a todas); o
  orçamento filtra a composição do Radrasys pelas variações escolhidas.
  Precificação do cadastro do kit tem três modos: margem por faixa da Tabela de Preços, **% de lucro do
  produto** (`precificacao = {modo:'lucro', margemPct}`, margem sobre o preço: preço = custo ÷ (1 − lucro)) e
  preço fixo. Produtos vinculados ao kit (`kitProdutos`) guardam modelo e variação padrão
  (`variacaoPadraoId`); na cotação o vendedor troca modelo e variações de cada um (`REAL.kitProdutosSel`) e as
  matérias-primas deles entram em `REAL.kit` com `origemKitProduto`. Esses itens não passam por papel/nesting
  próprio: usam as fórmulas simples sobre a geometria do produto principal.
  **Base de cobrança do produto (pedido de 06/10/2026):** o cadastro do kit (Administração > Produtos) tem "Como este
  produto é cobrado" — `estudio_kits.dadosJson.baseCobranca` (sem migration; `shared/base-cobranca-produto.ts`, validada em
  `estudio-kits.ts`, lista repetida em `BASES_COBRANCA_PRODUTO` do HTML, conferida por `kit-base-cobranca.test.ts`): área líquida,
  área do nesting, área geral, perímetro externo, perímetro total ou unidade, as mesmas fórmulas das matérias-primas. Com a base
  definida, cada linha da composição é a quantidade **por unidade da base** (ex.: LED = módulos por m² de área líquida × custo atual
  da matéria-prima) e as linhas novas já nascem com essa fórmula; trocar a base oferece reaplicá-la às linhas existentes, e a
  linha com outra fórmula fica marcada "≠ base do produto". É só uma base padrão para o cadastro: o que vai ao orçamento continua
  sendo o `formulaType` de cada linha (nenhuma fórmula nova no snapshot/servidor de cotações). Vale para qualquer produto, inclusive
  os de categoria Pintura, **mas o assistente de pintura do orçamento (`resolverItensPintura`) continua escolhendo matérias-primas
  por nome, não lê os produtos cadastrados**. A API do MubiSys não traz custo por variação (`valor_final` das variações da
  Iluminação LED, produto 208, é 0): o custo de cada variação vem das matérias-primas ligadas a ela em "Vale para". Produto vinculado
  ao kit sem nenhuma linha de composição avisa no passo de Composição que nada será somado (antes somava zero em silêncio).
  **Gabarito de Fixação (MubiSys produto 127, pedido de 05/10/2026):** entra automaticamente no kit de todo
  produto (`kitProdutosPadrao`, slot implícito `127_570` = modelo Kraft), com checkbox para excluir
  (`REAL.gabaritoAtivo`) e troca de modelo na cotação (MDF/Eucadur e Papelão Onda B usam a composição normal).
  No kraft (#1098, bobina de 1200 mm), `formulaType: "gabaritoKraft"` cobra faixas × 1,2 m × largura do letreiro
  aberto na prancha, com faixas = ceil(altura ÷ 1200 mm); regra em `shared/gabarito.ts` e repetida em
  `FORMULA_TYPES` do HTML, validada no servidor (`estudio-cotacoes.ts`). O custo é por m² de bobina; a base de
  cobrança real do #1098 (m²/ml/rolo) ainda não é lida pelo CPQ, então confira no cadastro da bobina.
  **A composição só aparece depois do nesting** (pedido de 05/10/2026): o fluxo é Nesting (6) → Composição (7) →
  Orçamento (8), e o passo da Proposta mostra só um aviso curto (`renderComposicaoDoModelo`), sem lista de matérias-primas,
  produtos do kit nem variações — tudo isso é conferido e ajustado no passo 7.
  No passo de Composição o vendedor também acrescenta/remove produtos do kit (busca + modelo/variações, `htmlProdutosDoKit` no HTML do CPQ) e liga/desliga a embalagem. O passo de Nesting só mostra as chapas da composição e roda sozinho: a análise de cores (sem perguntas; padrões: sem iluminação, vinil branco, face acrílica detectada pelo kit, sem laminação) e a aprovação automática acontecem em segundo plano (`iniciarNestingAutomatico` no HTML do CPQ), sem parar: quando não há chapa de acrílico equivalente (ΔE00 ≤ 2), entra acrílico transparente + adesivo Imprimax e o cliente é avisado (`htmlAvisoCoresAutomaticas`, nos passos de Nesting e Composição; o cliente envia `autorizaAdesivoSobreAcrilico: true` sozinho, decisão do usuário 05/10/2026, que substitui a autorização manual abaixo). As linhas de adesivo aparecem na tabela da Composição (`htmlLinhasAdesivoComposicao`) só como exibição: o custo já entra no orçamento por `custoMateriaisCorTotal`, não em `REAL.kit`. A caixa de Pintura fica no passo de Composição.
  **Regra de pendência das cores (pedido de 05/10/2026):** se a análise de cores sugere adesivo, ele **entra na
  Composição** mesmo quando o custo não fecha (bobina/preço do vinil sem cadastro) — nunca é descartado nem vira
  custo zero. `aprovarCoresESeguirReal` aplica a face/adesivo, tenta aprovar e, se o servidor recusar, guarda a
  mensagem em `colorAnalysis.pendenciaAprovacao` e **roda o nesting do mesmo jeito**. `htmlPendenciasCores` destaca o
  problema (passos Nesting, Composição e Orçamento) com as opções de decisão e o botão "Refazer análise de cores e
  nesting"; `resumoCustoCoresReal` conta a pendência com ou sem aprovação, o que bloqueia aprovar o preço, e o servidor
  continua exigindo o mapeamento aprovado para emitir.
  **Cores da face indicadas no desenho (pedido de 06/10/2026):** a leitura automática das cores pode errar (ex.: letras brancas
  redesenhadas em preto, lidas como #000000). Na **Ficha técnica (passo 5)** o cartão "Cores da face" (`htmlCartaoCoresFace`, `#cores-face-card`)
  mostra a face com cada peça clicável: o vendedor seleciona peças (clique, "Selecionar" por cor ou "Selecionar todas") e indica a cor
  por paleta (uma cor por matéria-prima de chapa com cor cadastrada, `GET /api/letra-caixa/cores/paleta`), pelas cores do desenho ou por
  seletor livre. A cor é por **caminho do SVG** (mesma numeração do servidor: todo `<path>` fora de `<defs>`, de 0 em diante; o Vectorizer.AI
  dá um caminho por forma — `group_by=none` —, o traçador local junta as formas de uma cor num caminho só). `REAL.coresFace.mapa` guarda as
  indicações, amarradas à assinatura da arte (`assinaturaSvgArte`: outra arte descarta). Elas vão em `coresManuais` para
  `POST /api/letra-caixa/cores/analisar-svg` (`aplicarCoresManuais` em `cpqCoresMateriais.ts`: o caminho vira região sólida da cor
  indicada, sem Pantone/CMYK/degradê, e a região ganha o aviso "Cor indicada pelo vendedor…" no snapshot). O servidor então casa o acrílico mais
  parecido como antes, e **cada cor de acrílico vira uma matéria-prima na Face, com o seu próprio nesting; o fundo (PVC) sempre cobre
  o letreiro inteiro** (deriva de todas as peças da camada Face, não só das de uma cor) — coberto por `cpq-duas-cores-nesting.test.ts`.
  Mudar uma cor invalida a análise de cores, o nesting e as aprovações dependentes (`aoMudarCoresFace`).
  **Composição segue as cores do projeto (pedido de 07/10/2026):** ao seguir para o nesting, `aplicarComposicaoSugeridaCoresReal` tira da
  Composição o acrílico padrão do cadastro (ex.: branco) e põe uma chapa por cor do projeto (amarelo no lugar do branco; duas ou três cores =
  duas ou três chapas, e a que o projeto não usa sai), com o selo "Cor da arte" na tabela. Quem é "Face" para essa troca é decidido por
  `linhaFaceSubstituivelPorCor` (HTML): a linha de papel Face **e o acrílico sem papel informado** — o editor de kit e a ficha do MubiSys
  criam as linhas com papel vazio, e antes o acrílico branco ficava ao lado das cores e o nesting pedia para vinculá-lo. Não são tocados:
  acrílico de outro papel (Fundo…), `renderRole` de outra peça, linhas automáticas (pintura, solda, produto do kit) e **linhas da ficha
  oficial do MubiSys (`composicaoItemId`)** — o servidor confere todas contra o espelho na emissão (`validarBOMComAcabamentosNoServidor`) e
  recusa o snapshot que omite uma. Limitação aberta: uma linha de BOM oficial com papel Face é removida pela troca e a emissão é recusada
  com "A BOM mudou…"; resolver exige o servidor aceitar a substituição por cor declarada no snapshot (e decidir o destino dos acabamentos e
  equipamentos da linha trocada). A paleta do cartão envia só o hex: duas chapas com a mesma cor (ex.: Acrílico Branco e Transparente, as
  duas brancas) empatam no ΔE00 e o servidor fica com a primeira; o vendedor troca no menu do passo Nesting. Testes:
  `cpq-composicao-face-cor.test.ts` (extrai as funções do HTML e roda sobre kits simulados).
  **Pintura só em parte do letreiro (pedido de 06/10/2026):** nem tudo leva tinta (ex.: o perfil já vem pintado de fábrica na cor certa).
  No mesmo cartão, o bloco "Pintura das peças" reaproveita a seleção de peças: o vendedor escolhe a **cor da tinta** das selecionadas
  (cores já usadas, cores do desenho ou seletor livre; "Sem pintura nas selecionadas" e "Desfazer toda a pintura"), e o seletor
  "Ver cores da face / Ver pintura" mostra o desenho com a cor de pintura de cada peça (cinza claro = sem pintura). `REAL.coresFace.pintura`
  guarda caminho do SVG → cor, preso à mesma assinatura da arte; marcar a primeira peça habilita `REAL.pintura` (o tipo — tradicional,
  metalizada, poliéster — continua sendo escolhido na Composição). As linhas de pintura do assistente (`resolverItensPintura`; o
  adicional de PVC segue `fixo`) usam a fórmula **`areaPintada`** = área líquida só das peças marcadas, escalada à área líquida do letreiro
  (`resumoPinturaPecas`); **sem nenhuma peça marcada, ou sem conseguir medir (aviso no cartão), vale o letreiro inteiro**, como antes. A
  área por peça (`areasLiquidasPorCaminho`) aplica a regra da `classifyGeometry` a todos os caminhos juntos: cada contorno externo soma ao
  caminho dele e cada vazado desconta do menor contorno que o contém, **mesmo que seja de outro caminho** — então formas empilhadas em
  caminhos diferentes não são contadas duas vezes e a soma das peças fecha com a área líquida do letreiro (a peça que é "furo" de outra
  vale 0). `measureSubpath` guarda o resultado por contorno (limite de 4000) para a geometria geral e a por peça não medirem duas vezes.
  **A cor da tinta escolhe a matéria-prima** (decisão de 07/10/2026): as cores **diferentes** marcadas decidem o item do catálogo —
  tinta PU tradicional = "Tinta PU [N cores]" com N = nº de cores marcadas (teto 4, `MAX_CORES_TINTA_PU`; acima disso o assistente avisa que o
  catálogo não tem), metalizada = **uma linha por matéria-prima de metal** (`PINTURAS_METALICAS`: Bronze, Prata, Azul Bic e Dourado Vila
  Rica; Azul Bic e Vila Rica têm item próprio, e Bronze, Prata e qualquer cor sem metal escolhido caem em "dourado/prata/bronze"), cada
  uma com `coresPintura` e cobrada **só pela área das peças dessas cores** (a soma das linhas fecha com a área pintada), poliéster = uma
  linha. Os hex dos metais são aproximações para o desenho (o metal é reconhecido pelo hex exato); quem manda no que é cobrado é o
  catálogo. Com peças marcadas o assistente da Composição **não pergunta** "Quantas cores?", "Cores adicionais?" nem "Cor do metal?"
  (`podeConfirmarPintura`); só o acabamento/verniz da tradicional continua sendo perguntado. Mudar peças ou cores depois de a pintura estar
  no orçamento **refaz as linhas na hora** (`reaplicarPinturaSeConcluida`; se as respostas deixarem de bastar, a pintura volta a pedir
  confirmação e as linhas saem). Cada cor aceita um **nome/código da tinta** digitado (ex.: "RAL 9010"; sem texto vale o nome do metal) em
  `REAL.coresFace.nomesTinta`, só informativo. No snapshot a linha vira `fixo` com a área já calculada (mesmo recurso da solda,
  `formulaParaServidor`; a linha de metal é sempre `fixo`) — ou `area` quando não há marcação, que o servidor segue conferindo — e o
  resumo vai em `pinturaPecas` (opcional **sem default**: áreas, nº de peças e cor/nome/área/peças por cor; `pinturaPecasSchema`). O
  servidor só confere a coerência (`erroPinturaPecas` em `shared/pintura-pecas.ts`: área pintada ≤ área líquida, somas por cor e área
  total iguais à medida do snapshot), não remede as peças. **Limites:** não há catálogo de tintas com código de fabricante (o código é
  texto livre); o verniz e o adicional de PVC são os mesmos para todas as cores; a medida é por amostragem, como o resto da geometria.
  **Troca do material sugerido (mesma data):** no aviso do passo Nesting (`htmlAvisoCoresAutomaticas(true)`) cada cor sólida tem o menu
  "Trocar o material desta cor" (chapas por matéria-prima, adesivos Imprimax e adesivo impresso; `listarOpcoesCor`, devolvido em `opcoes` ao lado
  de `resultados`, **fora** do snapshot). A escolha segue em `escolhas` (`{regionKey, corHex, tipo, id}`, casada por chave **e** cor) e o
  servidor a valida (`CpqEscolhaCorInvalida`: material inativo, ou incompatível com a iluminação — transmissão zero/abaixo do mínimo; sem
  transmissão cadastrada fica escolhível **com aviso**): inválida cai na sugestão automática com aviso, sem derrubar a análise. O resultado
  traz `escolhaManual: true` (também em `estudio_mapeamento_cores_cotacao.detalhes_json` e no schema/validação do snapshot, opcional sem default), e
  a lista `alternativas` continua com no máximo 5 itens, com a escolhida sempre dentro. No passo Composição o aviso é só leitura.
  **Embalagem Acabamento (MubiSys #4258, pedido de 05/10/2026):** item especial do CPQ, incluído em toda
  cotação e removível pelo vendedor (checkbox no Resumo financeiro). Não tem consumo: cobra 3,5% sobre o
  preço de todos os outros itens (`EMBALAGEM_PCT`/`aplicarEmbalagem` no HTML); o snapshot guarda
  `embalagemPct`/`embalagemValor` e `estudio-cotacoes.ts` confere a fórmula. **Ainda não existe em
  Comercial > Propostas** (módulo React).
  Em Administração > Configurações, formas de pagamento e as taxas totais do
  cartão por plano (1x a 6x) ficam em `config/geral`. Cada cotação salva um
  snapshot das opções e taxas: o link começa em PIX dividido em duas partes
  iguais (50% + 50%), permite simular cartão, boleto e TED/DOC conforme
  habilitados, e inclui a condição escolhida na mensagem do WhatsApp e na
  resposta registrada para o vendedor.
  O catálogo do CPQ deriva um SKU Radrasys determinístico do ID MubiSys de
  cada produto (`SKU-000123`) e compõe um SKU de modelo com o ID da variante
  (`SKU-000123-M007`); os dois aparecem no fluxo e podem ser buscados na
  Administração. Não há coluna nova no banco, pois os códigos derivam dos IDs
  já estáveis do catálogo.
  A composição e descrição comercial são configuradas por produto/modelo no
  cadastro de kit e gravadas em `estudio_kits` no Postgres. A descrição é
  pré-preenchida na proposta do vendedor; o snapshot público registra o texto
  final da cotação.
  O cadastro de kit também permite clonar a composição e os produtos vinculados
  de outro modelo. Cada linha de matéria-prima pode ter opções de variação e
  uma opção padrão para novos orçamentos; “Nenhuma” mantém o material
  principal. A busca inclui matérias-primas de todas as unidades. Ao cadastrar
  uma opção com unidade diferente, o editor avisa que o orçamento usará a
  quantidade calculada sem conversão automática. O vendedor pode trocar a
  escolha em cada orçamento, recalculando o custo sem alterar o padrão salvo.
  O snapshot da cotação pública salva e exibe as variações escolhidas.
  No cadastro do cliente do CPQ, razão social/fantasia/endereço vêm da
  consulta de CNPJ, enquanto e-mail e WhatsApp são informados manualmente e
  incluídos no snapshot da cotação; os campos de contato da API são ignorados.
  Para CPF, o nome informado manualmente também preenche o nome fantasia.
  O cliente é salvo em `estudio_clientes` quando inicia e conclui uma cotação,
  pode ser localizado pelo CPF/CNPJ no próximo cadastro e é listado na aba
  Clientes da Administração. Cotações antigas alimentam essa base na migration
  de criação da tabela.
  Na etapa raster → SVG do CPQ, a foto passa obrigatoriamente pela reconstrução
  com GPT Image no servidor antes do Vectorizer.AI. Para “somente logo”, a
  chamada inclui `docs/prompts/prompt-1b-extracao-logo-vetorizacao.md`; o usuário
  revisa e aprova a imagem antes da vetorização. Um ticket HMAC com `JWT_SECRET`
  vincula o usuário e o hash SHA-256 do PNG à rota `/api/letra-caixa/vetorizacao`
  e expira em 30 minutos. Após uma vetorização bem-sucedida, outro ticket permite
  rasterizar edições do SVG no editor e vetorizar novamente. Configure
  `VECTORIZER_API_ID` e `VECTORIZER_API_SECRET`; a produção cobra 1 crédito por
  chamada. SVG já vetorizado passa direto. No passo raster → SVG, o CPQ aplica
  o Prompt 2: normaliza caminhos vetoriais para preenchimento branco e contorno
  preto; rejeita raster, texto, formas fora de caminho, transforms, recursos
  externos, duplicados e contornos abertos; e compara a silhueta rasterizada
  com a arte aprovada em 1024 px (aprovado: IoU ≥ 95% ou, aceitando diferença de borda de ~0,4%, ≥ 97%, com
  variação de proporção e deslocamento ≤ 1%; revisão manual do vendedor: IoU ≥ 85%, proporção ≤ 3% e deslocamento
  ≤ 2%; abaixo disso, bloqueado. A faixa manual é de 05/10/2026: o limite único de 95% reprovava vetorizações
  boas de letras finas). Sobreposição, mapa de diferenças, preview PNG e relatório
  podem ser baixados. O nesting local só é liberado após passar nos limites e
  o vendedor confirmar letras, símbolo e isolamento. SVG recebido sem bitmap
  de referência exige a mesma revisão manual, com validação estrutural. Após
  receber o SVG, o CPQ calcula caminhos e nesting localmente (não há API
  externa de nesting configurada), e ainda exige confirmação de escala física.
  Cada cotação mantém seu snapshot em `propostas.observacoes` com o prefixo
  `[ESTUDIO_COTACAO_V1]`; esses snapshots são excluídos da lista do módulo
  comercial Propostas.
  Em 03/10/2026, ambos os fluxos ganharam análise consultiva de preço com
  `gpt-5-mini` e aprovação humana obrigatória: novo item de Propostas e link
  final do CPQ exigem assinatura de preço aprovada por `gestor`, `admin` ou
  `master`. O recibo HMAC usa `JWT_SECRET`, registra o aprovador no snapshot e
  fica vinculado aos custos, medidas, composição e preço base; mudanças nesses
  dados exigem nova aprovação. Sugestão GPT expira em 20 minutos e aprovação
  em 7 dias. O modelo não consulta mercado nem determina o preço final. O
  servidor confere subtotais e fórmula enviados, mas ainda não reconsulta toda
  a composição/custo do MubiSys nem resolve a margem da Tabela de Preços; a
  centralização completa do cálculo segue no plano
  `docs/configurador-inteligente-vendas.md`.
- **Nomenclatura "Gemini" sobrevivendo na UI e em nomes de campo**, apesar de
  o LLM já ser 100% OpenAI desde a Fase 1 do `docs/sprint-saida-forge`:
  `geminiAnswer`/`geminiAnswerIsGeneral` (`server/routers.ts`,
  `client/src/pages/operacoes/Conhecimento.tsx`), o enum
  `z.enum(["gemini", "manual"])` em `server/routers.ts`, e textos "Powered by
  Gemini"/"Gemini está analisando..." em
  `client/src/pages/logistica/InsightsLogistica.tsx` e
  `client/src/pages/operacoes/SugestoesConhecimento.tsx`. Não é integração
  ativa (não chama SDK/API do Gemini) — é só nome/copy que ficou pra trás.
  Fora do escopo da Fase 7 (que tratava só de módulos/env/config mortos do
  Forge); renomear é tarefa separada, cuidado com o enum `"gemini"` que pode
  estar persistido em dados existentes.
- **Pré-processamento e redesenho de letra caixa via GPT Image ainda sem validação real.**
  `client/cpq-letreiros-express.html` chama a rota autenticada
  `POST /api/letra-caixa/redesenho`; a chave OpenAI fica no servidor. A
  reconstrução é obrigatória para raster antes da rota do Vectorizer; no escopo
  “somente logo”, o serviço concatena Prompt 1B. O fluxo usa
  `server/services/letraCaixaRedesign.ts` e `generateImageEdit`
  (`server/_core/llm.ts`), endpoint `/v1/images/edits`, modelo
  `gpt-image-2.5-sunburst`, qualidade `xhigh`, tamanho automático e saída PNG.
  Em 28/09/2026 a chamada real devolveu 429 `insufficient_quota`; em
  05/10/2026, já com crédito, o endpoint aceitou a foto principal + 2 imagens
  extras (arte sintética, qualidade `low`), mas ainda falta uma reconstrução
  real em `xhigh` com uma foto de fachada.
  **Referências adicionais da mesma logo (05/10/2026):** o passo da foto aceita
  até 2 imagens extras (site oficial, rede social, papelaria, outra) escolhidas
  pelo vendedor; nada é buscado na internet (o Prompt 1 §12 proíbe busca
  automática e a chamada não tem ferramenta web). Com extras, o navegador reduz
  as imagens (JPEG; principal ≤ 1,3 MB, extras ≤ 0,8 MB — o corpo na Vercel é
  limitado a 4,5 MB) e envia JSON para `POST /api/letra-caixa/redesenho-referencias`
  (`server/services/cpqReferenciasLogo.ts` valida bytes/tipo e monta a instrução:
  a foto principal manda na versão da logo, extras só tiram dúvidas e versões
  diferentes não se misturam). Sem extras, o fluxo antigo (`/redesenho`, corpo
  binário) segue igual. Ambas as rotas devolvem o mesmo ticket `X-Redesenho-Token`.
- **Geometria dos Prompts 2 e 3 do CPQ ainda exige validação de engenharia.** Os
  PDFs do usuário foram transcritos em `docs/prompts/prompt-2-vetorizacao.md` e
  `docs/prompts/prompt-3-area-perimetro-prancha.md`. Raster aprovado é enviado
  pelo servidor ao Vectorizer.AI e o SVG de caminhos volta para o navegador,
  que calcula medidas e prancha. Configure `VECTORIZER_API_ID` e
  `VECTORIZER_API_SECRET`; produção cobra 1 crédito por chamada. A integração
  ainda precisa de uma vetorização real para validar o parser e a geometria. A
  área é aproximada por amostragem; caixas de peças que se cruzam geram aviso,
  pois o protótipo não faz união booleana de formas sobrepostas.
  **Altura dos elementos na Ficha técnica (pedido de 05/10/2026):** o passo 5 do CPQ
  (`painelAlturaElementos`, `classificarAlturasElementos` no HTML) conta quantos
  elementos têm menos de 8 cm, entre 8 e 11 cm e mais de 11 cm de altura vertical, com
  desenho numerado e tabela por elemento. Elemento = contorno externo de
  `REAL.geomRaw.pieces` (o ponto do "i" e acentos contam à parte; letras coladas
  pelo vetorizador contam como um só); altura = caixa envolvente da peça na
  escala física, comparada em mm inteiros (80 mm e 110 mm pertencem à faixa entre 8 e 11 cm); peça a
  até 5 mm de qualquer corte recebe aviso, por causa da tolerância de ±1% da escala. O
  objetivo é alimentar as linhas "Produtividade Solda" por tamanho
  (`shared/produtividade-solda.ts`): `contagemElementosPorAltura()` devolve
  `{abaixo8, entre8e11, acima11}` para isso, mas **a ligação com a composição/orçamento ainda não
  existe** — a contagem só é exibida e não entra no snapshot da cotação.
  **Produtividade de solda automática (pedido de 06/10/2026):** o vendedor escolhe só o tipo de
  fixação (etapa 1); o sistema escolhe as "Produtividade Solda …" na Ficha técnica e as acrescenta ao orçamento,
  quantificadas pelo **perímetro total (externo + vazados, em metros) de cada faixa de altura** (menor que 8 cm, entre 8 e 11 cm, maior que 11 cm).
  O produto não cadastra produtividade na composição. O motor é puro, em `server/services/cpqSoldaProdutividade.ts`:
  `detectarMaterialLetreiro` (subcategoria do kit > tipo do produto > título > composição; divergência só informa) e
  `sugerirProdutividades` (tamanho como filtro — marca exata da faixa +30, marcada para mais de uma faixa +20, outra faixa exclui —, fixação por **igualdade de conjunto**, material e estilo — cursivo, aro
  recuado, frontlight, F/F… — pelo título/tipo contra o nome, devolvendo motivos e confiança alta/média/baixa; **regras
  treinadas vencem a heurística**). As candidatas são as produtividades relacionadas ao produto
  (`estudio_kits.dadosJson.produtividadesRelacionadas`) ou, se não houver nenhuma, todo o cadastro. Rotas em
  `server/routes/estudio-solda-produtividade.ts` (`/api/letra-caixa/solda/*`): `sugerir` e `correcoes` (o vendedor trocou a
  sugestão) para qualquer usuário logado; `regras`, `correcoes` (listar, descartar, virar regra) e `simular` só para
  gestor/admin/master. Tabelas `cpq_solda_regras` e `cpq_solda_correcoes` (migration `0091`); uma regra exige ao menos uma
  condição e a fixação dela é um conjunto exato. A unidade da produtividade no MubiSys não é conferida: a quantidade é o
  perímetro em metros (só avisa se a unidade for hora ou área).
  **No CPQ (HTML):** `REAL.tiposFixacao` na etapa 1 (`htmlFixacaoSolda`; até 3, "sem fixação" exclusivo; **obrigatório só
  quando `adminState.kits[chave].categoria === 'Letreiros'`**). `classifyGeometry` guarda `len` de peças e contornos e
  `classificarAlturasElementos` soma o perímetro de cada elemento (contorno + vazados) por faixa
  (`perimetrosPorAltura`). `garantirSugestaoSolda` consulta `/solda/sugerir` quando o pedido muda (mesmo padrão do peso: a
  chave é o próprio pedido) e `painelSoldaProdutividade` aparece na Ficha técnica e na Composição, com material (detectado ou
  escolhido), troca de produtividade por faixa, motivos, confiança e custo. As linhas entram em `REAL.kit`
  (`origemSoldaAuto`) com as fórmulas `soldaPerimAbaixo8`/`soldaPerimEntre8e11`/`soldaPerimAcima11` quando a Ficha técnica é confirmada, e **no
  snapshot viram `fixo` com a quantidade já calculada** (`formulaParaServidor`), então `estudio-cotacoes.ts` e a importação
  em Propostas não conhecem a fórmula nova; o resumo da escolha vai em `soldaProdutividade` e a fixação em `tiposFixacao`
  (ambos `.optional()` **sem default**, para não mudar a assinatura de cotações antigas). Remover a linha automática a
  dispensa até "Refazer sugestão"; produtividade ausente, ambígua ou removida **só avisa** (Composição e Orçamento), não
  bloqueia. A troca do vendedor é enviada como correção ao confirmar a composição (uma vez por combinação). Mão de obra de
  solda fica fora do peso.
  **Configurador (treino):** Administração > Produtividades de solda (`adminSolda`, `soldaAdmin` no HTML; as rotas exigem
  gestor/admin/master e a tela só mostra o erro do servidor). Três seções: correções pendentes (transformar em regra,
  escolhendo quais condições do contexto entram — material, fixação, faixa, tipo do produto — mais palavras do título e
  prioridade; ou descartar), regras (criar, editar, ativar/desativar, excluir) e simulador (o que o sistema escolheria, com
  motivos e alternativas). Regra nova é o jeito de corrigir um erro recorrente: a primeira que combina vence a pontuação.

## CPQ renderização 3D (Visualização 3D, etapa 8 de 9)

Fluxo do CPQ: … Nesting (6) → Composição (7) → **Visualização 3D (8)** → Orçamento (9). A aparência **não altera preço**: o 3D só
consome o snapshot; mudou vetor, escala, nesting, cor, composição, papel, material, perfil visual, profundidade ou fixação, a
aprovação 3D cai (`invalidarRender3dReal` no HTML; o servidor confere de novo na emissão).

- **Servidor decide** (`server/services/cpqRender3d.ts`; tipos em `shared/cpq-render3d.ts`, presets PBR em
  `shared/cpq-render3d-presets.ts`, SVG seguro em `shared/cpq-render3d-svg.ts`): `resolveCpqRender3dSpec` monta o `CpqRender3dSpec`
  (SVG aprovado + medidas + construção do kit + regiões por `pathIndexes` + materiais com perfil/versão/PBR/espessura), calcula o
  `specHash` (avisos e pendências ficam **fora** do hash) e assina um ticket HMAC (`JWT_SECRET`). O vendedor aprova + sobe 3 previews;
  `verificarRender3dNaEmissao` refaz o spec dos mesmos dados na emissão e recusa se o hash, a construção ou os perfis mudaram.
  Pendências (`blockers`) respondem 422 estruturado e impedem aprovar: construção ausente, papel não confirmado/ambíguo/incompatível,
  espessura ausente, profundidade que não comporta face+fundo, material sem perfil visual (vira preset **estimado**) e perfil genérico.
  Perfil visual ainda não calibrado e cor/textura não cadastrada só **avisam**.
- **Rotas** `/api/letra-caixa/render3d/*` (`server/routes/estudio-render3d.ts`): `spec`, `aprovar`, `preview/:tipo` (PNG/JPEG até 3 MB;
  a aprovação só aceita URLs do UploadThing), `material-profiles` (+ `assets`) e `material-links/:mubisysMateriaPrimaId` — a administração
  é de gestor/admin/master. O link público fica em `estudio-cotacoes.ts`: `GET /api/letra-caixa/cotacoes/:token/render3d` e
  `/cotacoes/grupo/:grupoId/render3d` (sem custos, margem, fórmulas nem notas; 404 em cotação sem 3D).
- **Tabelas (migration `0098`)**: `cpq_render_material_profiles` (versionado: `slug`+`versao` único, `calibrado`),
  `cpq_render_material_assets` (mapas PBR no UploadThing: tipo, MIME real, SHA-256, escala física do tile, espaço de cor),
  `cpq_render_material_links` (matéria-prima MubiSys → perfil + overrides de cor/rotação do veio) e `cpq_render3d_approvals`
  (auditoria). **Perfil usado numa aprovação é imutável**: editar cria nova versão, reaponta os vínculos e invalida a emissão antiga;
  o link público reconstrói a versão aprovada (`criarFonteFixada`). A foto de textura é referência, nunca mapa PBR derivado.
- **Cor** (o 3D desenha cada peça na cor da matéria-prima, pedido de 07/10/2026): override do vínculo > cor HEX cadastrada na matéria-prima
  (aparência, migration `0094`) > **cor de amostra do cadastro de cor da chapa** (`estudio_chapas`: CMYK completo, senão o primeiro Pantone
  da lista que existe na tabela de referência — o formato principal, `corHexDoCadastroDeChapa`; formato com `temCor` falso é ignorado) > cor
  do perfil. A cor só vira `overrides` (logo no hash, no snapshot e no link público) se o perfil não tem mapa `baseColor`, e **vale também
  para material sem perfil visual** (preview estimado; só face/retorno/fundo/perfil — LED e fixação mantêm o preset). Região da face feita
  de **chapa** (ou "sem adesivo", que segue a face da composição) usa a cor do material; região de **adesivo** (Imprimax/impresso) mantém a
  cor da arte, que é a do vinil; sem cor cadastrada a arte segue como aproximação. Sem HEX nem cadastro de cor o 3D avisa e usa a cor do
  perfil. A tabela "Materiais e perfis visuais" do passo 8 mostra a cor usada em cada peça (e "aproximada" quando não é a cadastrada).
  A transmissão do acrílico ainda **não** lê `estudio_chapas`: vem do perfil.
- **Kit**: `estudio_kits.dadosJson.render3dConstruction` (tipo de iluminação, profundidade, afastamento, aba, passo/clearance de LED —
  **sem valor padrão**: ausência é pendência) e `renderRole` por linha (validados em `estudio-kits.ts`; o papel é sugerido por
  `sugerirRenderRole`, mas só vale confirmado). **Produto sem construção 3D no kit dispensa a etapa** (`render3dDispensado` no HTML) e
  emite como antes; com construção cadastrada, o link da cotação só sai com 3D aprovado. **O papel 3D confirmado também vale para o nesting**
  (07/10/2026): a ficha do MubiSys e o editor de kit criam linhas com `papel` vazio, e o nesting pedia para vincular cada chapa à Face/Aro/Fundo
  de novo. No HTML, `camadaFisicaDoKit` usa o texto do papel e, sem ele, o `renderRole` herdado do kit (`face`→Face, `return`→Aro, `back`→Fundo;
  `profile` tira a linha do nesting, como "perfil" no nome); `camadaFisicaKit` (só o texto) segue decidindo a troca da face por cor do projeto, porque
  ali a linha da ficha oficial do MubiSys não pode sair da composição. Escolher a camada no bloco "Vincule as chapas" também grava o `renderRole`
  da linha (sem sobrescrever um já confirmado). A faixa gerada do Aro continua exigindo o papel Aro escrito.
- **Cliente** (`client/src/cpq3d/`): ilha React 19 + React Three Fiber 9 montada pelo HTML do CPQ. O `render()` do legado recria `#shell`,
  então a ilha mantém hosts persistentes que `window.CPQ3DIsland.sync()` move para os pontos de montagem (`#cpq-render3d-root`,
  `#cpq-materiais3d-root`, `[data-cpq-3d-publico]`); o HTML fala com ela por `window.CPQ3D_BRIDGE`. O HTML mora em
  `client/cpq-letreiros-express.html` (entrada `cpq` do Vite; `server/_core/vite.ts` o serve no dev; `client/public/estudio-letra-caixa.html`
  segue redirecionando com a query). `client/src/cpq3d/**` fica **fora** do `tsconfig.json` e tem `tsconfig.cpq3d.json`, porque o R3F
  acrescenta elementos ao JSX global que quebram a tipagem das demais páginas; `yarn run check` roda os dois. Geometria: face
  (`ExtrudeGeometry` com vazados), lateral oca por offset do `clipper-lib`, fundo, LEDs em `InstancedMesh` (nunca uma luz por LED),
  halo na parede (forte no backlight, só um respingo no frontlight); Dia/Noite e visão explodida só animam a cena. **Letreiro aceso à
  noite** (`cenaIluminada` em `cena.ts`): acende quando a construção é iluminada **ou quando a composição tem material com papel LED**,
  mesmo que o kit esteja "sem iluminação" (o servidor só avisa); a face de acrílico, com transmissão ou ainda sem perfil visual
  (`faceAcendeComLed`) emite na própria cor com emissão mínima de `INTENSIDADE_FACE_ACESA`, e o LED visto através da face é limitado
  (`INTENSIDADE_LED_ATRAS_DA_FACE`) para não virar ponto estourado; face de metal/PVC opaco não acende. **Não há luzes pontuais à noite**
  (o verniz do acrílico refletia cada uma como um ponto estourado). O ambiente é um HDRI procedural local
  (`scripts/gerar-hdri-estudio.mjs` → `client/public/render3d/environments/studio-1k.hdr`), sem terceiros nem CDN.
- **Animação de montagem e GIF** (pedido de 07/10/2026): botão "▶ Animação de montagem" no viewer (passo 8 e link público — o mesmo
  `CpqRender3dViewer`). A linha do tempo é pura (`animacaoMontagem.ts`, função do tempo): peças abertas → encaixam de trás para a frente
  (fixadores, fundo, LEDs, retorno/perfil, face; cada uma com o seu afastamento, `EstadoCena.partes`) com a câmera girando, e em letreiro
  iluminado acende no fim (~9 s). O `useEstadoCena` (prioridade -10, antes das peças) aplica o quadro e a `Controles` move a câmera; ao
  terminar, Dia/Noite/Explodida passam a refletir o estado final; clicar em qualquer botão interrompe. **"⬇ Baixar GIF"** (`gifMontagem.tsx`,
  carregado sob demanda) renderiza a mesma linha do tempo num canvas descartável 800×500 em passos fixos de 60 ms (`gifQuadros.ts`, ~150
  quadros), reduz cada quadro a 256 cores (`gifenc`, dependência nova, JS puro, paleta própria por quadro) e baixa
  `montagem-do-letreiro.gif` (loop infinito, pausas de 0,7 s no início e 1,8 s no fim). **GIF guardado na aprovação (pedido de 07/10/2026)**: ao
  aprovar o 3D, depois dos 3 previews, o navegador gera o GIF (`gerarGifParaEnvio`) e o envia por `POST /api/letra-caixa/render3d/preview/animacao`
  (corpo `image/gif` de até 4 MB, `GIF_3D_MAX_BYTES`; `validarGif3d` confere assinatura GIF87a/89a, byte final 0x3B e lado de 240 a 1600 px; mesmo
  ticket do spec dos outros previews). A URL do UploadThing vai em `previewAnimationUrl` (**opcional** em `approval`, no snapshot `render3d.approval`,
  na visão pública e no JSON da cotação; sem migration — a tabela de auditoria `cpq_render3d_approvals` **não** tem coluna para o GIF). A geração é
  um extra: se falhar ou o envio falhar, a aprovação segue só com as 3 imagens e a tela avisa. Para caber no teto de 3,8 MB (o corpo na Vercel é
  de 4,5 MB) há degraus em `AJUSTES_GIF_ENVIO` — 800×500/60 ms/256 cores, 640×400/80 ms, 480×300/100 ms/128 cores, 400×250/120 ms/64 cores — e uma
  tentativa é abandonada cedo (`GifGrandeDemaisError`) quando o tamanho projetado passa do teto. No link do cliente o viewer baixa o GIF guardado
  (sem regerar; se o storage não responder, gera no navegador), usa-o no lugar das imagens quando não há WebGL, e a página mostra o GIF junto das
  imagens estáticas (`.cpq3d-animacao`, oculto na impressão: o PDF segue com os 3 previews). Aprovações antigas não têm GIF e continuam válidas.
  O `createRoot` do R3F **não** registra o catálogo do THREE (só o `<Canvas>` faz `extend(THREE)`): `gifMontagem.tsx` e `capture.tsx` chamam
  `extend(THREE)` sozinhos (sem isso, sem um Canvas montado antes, a cena falha com "HemisphereLight is not part of the THREE namespace" e o GIF sairia
  em branco — o GIF confere que a cena montou). `capturarPreview` agora reaproveita a cena do cache (`obterCenaEmCache`) em vez de triangular
  em cada captura.
- **Previews/PDF**: `capture.tsx` renderiza dia, noite e explodido em 1600×1000 com câmera fixa num canvas descartável. O link público e a
  impressão usam essas imagens (o CSS de impressão esconde o 3D interativo); sem WebGL cai nas imagens.
- **Validado (07/10/2026)**: `tsc` (os dois projetos), `vite build`, testes do resolver (32), do sanitizador de SVG (21), das rotas contra
  o banco de teste (6) e de geometria/cena; a migration `0098` aplicada pelo `drizzle-kit migrate`; e o **fluxo real do CPQ no Edge
  headless** (WebGL por software, `?semabas`), com login, kit de construção 3D, perfis visuais, ficha BOM importada e um wordmark com
  glifos reais (RADRAS, Arial Bold): proposta → foto → SVG → ficha técnica → nesting → composição → **3D** → orçamento → **emissão
  (COT-000049)** → link público. A emissão conferiu ticket/hash/perfis/construção; o link público (consultado também sem sessão) não
  traz custo, margem, recibo, fórmula nem nome de matéria-prima (usa "Face", "Fundo", "Iluminação", "Perfil lateral"), responde
  `no-store` e dá 404 para token inexistente. Ponte/ilha: 0 chamadas de `render()` em 15 s de repouso; 2 por entrada/saída da etapa; em
  20 ciclos de montagem os nós do DOM e os ouvintes ficam constantes (heap +1,2 MB, com platô); fora da etapa 3D por 25 s o host é
  desmontado (0 canvas) e volta a montar; 30 alternâncias Dia/Noite/explodida não disparam `render()`; mudar o papel 3D de uma linha
  invalida a aprovação e devolve à etapa 8 (1 `render()`).
- **Desvios do teste real** (para não superestimar a cobertura): a reconstrução por GPT Image (etapa 3) foi dispensada (custa crédito
  OpenAI; o botão foi liberado com um token fictício local) e o SVG entrou pelo caminho "enviar SVG pronto"; a validação de silhueta
  reprovou a arte sintética (IoU 83%) e seguiu pela revisão manual; o adesivo foi desconsiderado (sem preço de vinil no banco de teste);
  o preço foi aprovado pelo botão "Aprovar preço calculado" (sem GPT); upload de arquivo por `DataTransfer` (o `FileReader` não lê
  pastas temporárias no Edge headless). **Não validado**: o fluxo completo em GPU real (a GPU só foi exercitada num harness isolado, ver "Validação com GPU real"), logo com centenas de caminhos/curvas no fluxo real,
  backlight e kit sem iluminação, regiões multicoloridas e mapas PBR no fluxo real, calibração contra amostra física (os presets são
  pontos de partida; as tabelas da `0098` nascem vazias, então toda matéria-prima começa "sem perfil visual", o que bloqueia a
  aprovação até o gestor cadastrar em Administração > Materiais 3D); o bloom noturno fica forte em materiais brancos. Cores no monitor
  e a simulação de luz são aproximações: a amostra física aprovada é a referência final de fabricação.
- **Achados do teste real, já corrigidos**: (1) região de cor `pendente` num mapeamento aprovado (é o que "O projeto não precisa de
  adesivo" grava) bloqueava o 3D; agora usa a face da composição e avisa. (2) Letras com haste mais fina que folga + meio módulo
  (Arial Bold a 17 cm: haste ~3 cm contra 5,5 cm) ficavam sem LED; o layout cai no LED central ilustrativo (`buildLedLayout`).
  (3) `inspecionarSvgRender3d` tinha uma regex quadrática em `<defs>` sem fechamento (0,7 MB travavam o servidor ~15 s; o corpo JSON
  aceita 2 MB): agora o limite de tamanho vem antes das regex e `semDefs` é linear; também passou a recusar `<svg/onload=…>` e
  `animateTransform`/`animateMotion`.
- **Validado em 07/10/2026 (montagem animada, GIF e cores)**: testes de linha do tempo/GIF/acendimento/cores (cliente e resolver) e `tsc` do
  projeto cpq3d; no Edge headless (WebGL por software) com um letreiro de teste: cores por região (vermelho/amarelo), noite acesa, quadros
  fixos da montagem e o **GIF real** (800×500, 152 quadros, 3,5 MB, loop infinito, 324 s em renderização por software — em GPU real deve ser
  bem mais rápido, o que a medição seguinte confirmou). **Medido em GPU real (07/10/2026, Edge headless ANGLE/D3D11)**: o GIF 800×500 de
  152 quadros leva **8,5 s na UHD 620 e 8,7 s na MX150** (o gargalo é o codificador na CPU, não a GPU), 3,50 MB; com a CPU limitada a 4× mais lenta
  (só uma estimativa grosseira de celular, a GPU segue a do notebook) 22 s. Com logo mais pesado (150 formas extras de 24 vértices) o 1º degrau
  passa do teto e o GIF sai em 640×400 (13 s, 3,39 MB); com 400 formas extras, em 480×300 (11 s, 2,36 MB). O fluxo de aprovação (previews +
  GIF + envio + aprovar, com o servidor simulado) leva ~13 s. Não validado: celular de verdade, GIF do fluxo completo do CPQ com um logo real
  e perfis PBR com mapas.
- **Validação com GPU real (07/10/2026, harness isolado; sem alteração de código)**: Edge 126 headless com ANGLE/D3D11 em hardware, na
  **Intel UHD 620** (integrada) e na **NVIDIA GeForce MX150** (discreta de entrada), com a cena do viewer (sombras, HDRI, bloom, ACES,
  MSAA 4 + HalfFloat) e glifos reais das fontes do Windows (6, 16, 17, 33, 55 e 81 glifos e 432 círculos). Medido em `317f225` e conferido
  de novo no `8e93687` (render); `buildLedLayout.ts`, `clipper.ts` e `capture.tsx` são idênticos nos dois. O harness não está no repositório.
  **Render ok**: sombra ativa (1 luz direcional, mapa 2048², 4–5 malhas projetam e recebem; desligá-la muda 6–12% dos pixels), LEDs e bloom à
  noite, visão explodida com rótulos, duas cores por região. Na caixa real do viewer (1000×520, noite, GPU sincronizada, sem vsync):
  UHD 620 = 16–20 ms (49–62 fps) no DPR 1 e 45–50 ms (20–22 fps) no DPR 1,75; MX150 = 5–8 ms (122–187 fps) e 12–32 ms (31–83 fps). É
  limitado pela GPU (JS 1–4 ms/quadro) e pelos pixels (custo ~linear na área; um canvas de 1400×800 em DPR 1,75 cai a 7–13 fps nas duas),
  então um teto de DPR/MSAA menor é a alavanca se faltar fôlego em tela de alta densidade. **Gargalos abertos (CPU/inicialização, não GPU)**:
  (1) `construirCena` roda na thread da página e trava a aba: 0,2–0,6 s para wordmarks em Arial de 6 e 16 glifos, mas 4 s (17 glifos
  Georgia Bold a 3,2 m), 9 s (33), 15 s (55), 32–42 s (81) e 16 s para 432 círculos; **~93% é `deslocarRegioes` (offset do Clipper)** em
  `buildLedLayout.ts` (recuo da margem do LED e dos fixadores; no logo de 81 glifos 20 s + 16 s), a lateral oca custa só 1–3 s; o custo
  segue o nº de vértices, não o de glifos. `Qualidade: baixa` é 4–6× mais rápida (3–5 s). `capturarPreview` chamava `construirCena` de novo
  em cada uma das 3 capturas (previews do logo de 432 círculos: ~30 s cada; do RADRAS: 1–3 s) — **corrigido em 07/10/2026**: reaproveita a cena
  do cache (`obterCenaEmCache`). Candidatos: simplificar o contorno antes do recuo (tolerância ~0,5–1 mm), `jtMiter`, Web Worker e uma cena só para
  as 3 capturas. (2) Primeiro frame com cache de shader frio no D3D11: 4–11 s (1,2–2 s com cache quente; compilação síncrona dos 18
  programas). (3) Memória: ao desmontar o Canvas ficam vivos 1 `WebGLRenderer` e, com o composer, ~25 render targets/texturas por ciclo
  (~8 MB por ciclo na cena IMPÉRIO, com GC forçado); **reproduz com um `<Canvas>` com uma caixa só**, então não é do código do CPQ (R3F
  9.8.1/React 19) — vale revisar o descarte no desmonte; `construirCena` sozinho não vaza. Avisos de console inofensivos: `THREE.Clock`
  deprecado e `PCFSoftShadowMap` removido do three (cai em `PCFShadowMap`, que é o que o `shadows` do R3F acaba usando).
- **Observações do teste real, ainda abertas**: o servidor local recusa
  assinar factibilidade/3D com `JWT_SECRET` menor que 32 caracteres (o `.env` local de teste tem menos; os testes definem um
  fallback, o dev server não); o DTO público ainda expõe `mubisysMateriaPrimaId` e `profileId` (IDs internos, sem nomes nem custos);
  `aprovar` aceita URL de qualquer app UploadThing (não prova que é o arquivo que subimos) e qualquer usuário logado pode aprovar o 3D;
  `preview/:tipo` não tem cota por ticket nem limpa os arquivos de aprovações abandonadas; o aviso do WebGL "loseContext: context
  already lost" em cada captura é inofensivo (o `unmount` do R3F já descarta o contexto).

## CPQ nesting backend

`server/routes/estudio-nesting.ts` exposes authenticated `POST /api/letra-caixa/nesting`
and manager-only CRUD for chapa formats at `/api/letra-caixa/chapas`. Chapa dimensions
are stored in local Postgres table `estudio_chapas`, keyed by MubiSys raw-material ID;
the MubiSys API supplies the current material name and cost, but not sheet dimensions.
Migration `0064_narrow_strong_guy.sql` creates this table. Format rows must be entered
before the material can be nested. Migration `0065_clammy_roulette.sql` adds
the preferred-board flag and stores the CPQ proposal title and reference/redesign
image URLs.

**Motor de nesting (decisão de 05/10/2026):** `executarMotor` em `server/services/cpqNesting.ts` escolhe, nesta ordem,
(1) serviço Deepnest remoto (`DEEPNEST_REMOTE_URL` + `DEEPNEST_REMOTE_TOKEN`; o serviço é
`server/scripts/cpq-deepnest-service.mjs`, que embrulha o worker abaixo e roda numa máquina com o Deepnest),
(2) Deepnest local (`DEEPNEST_NODE_BIN`/`DEEPNEST_NODE_ENTRY`) e (3) o **motor interno**
(`server/services/cpqNestingInterno.ts`, roda em qualquer servidor; calcula dois empacotamentos e fica
com o de menor consumo: caixas giradas de 5 em 5° com MaxRects, e **contorno real** em `cpqNestingRaster.ts` — máscara
de células conservadora por peça e ângulo (4 lados + alinhamento da maior aresta), posição mais à esquerda/abaixo,
avançando pelo comprimento da chapa como quem fatia um pão; peças pequenas entram nos vazados das grandes; espaçamento
respeitado (verificado por geometria em `cpq-nesting-contorno.test.ts`); prazo de 12 s por chamada, depois vale o de
caixas). Entre as duas orientações da mesma chapa vale a de **menor consumo** (antes escolhia a de maior). É uma
estimativa conservadora (máscara até 1 célula maior por borda).
**Política de corte por matéria-prima (pedido de 05/10/2026):** `materia_prima_cadastros` (migration `0088`) ganhou
`processo_corte` (laser/router/plasma/faca), `rotacao_permitida` (`livre` | `veio`), `espacamento_mm` e `margem_borda_mm`; edita-se
em Administração > Produtos > Matérias-primas (**só chapa**: por decisão do usuário em 06/10/2026 bobina e perfil não têm o bloco "Corte e encaixe (nesting)"; salvar uma bobina zera esses campos). Precedência de espaçamento/margem: valor próprio > padrão
do processo > padrão do orçamento (`shared/politica-corte.ts`, resolvido no servidor por `carregarPoliticaCorte`). **Só o material
escovado tem regra de rotação**: `veio` limita as peças a 0° e 180° (motor interno e `rotations: 2` no Deepnest local/remoto);
os demais ficam `livre`, como sempre. A margem própria vale também na factibilidade (`CpqFactibilidadeMaterial.margemBordaMm`)
e cada resultado do nesting traz `espacamento_pecas_mm`, `margem_borda_mm`, `processo_corte` e `rotacao_permitida`. Valores
iniciais dos processos são pontos de partida (laser 3/8, router 8/12, plasma 10/20, faca 3/5 mm), não normas.
**Auditoria do nesting (05/10/2026):** (1) no escovado a **chapa também não vira 90°** (`orientacoesChapa`): virar a chapa
giraria as peças 90° em relação ao veio, que corre pelo lado maior; só vale a orientação com o lado maior em X, e a factibilidade
recebe a mesma regra (`CpqFactibilidadeMaterial.rotacao`: a peça não gira 90° e a emenda também não). (2) Na **bobina a peça gira 90°**
(só o rolo não gira): antes a factibilidade tratava uma peça mais alta que o rolo como "não cabe" e pedia emenda/redução mesmo
cabendo deitada. (3) Antes de chamar o motor, `verificarPecasCabemNaAreaUtil` recusa com aviso claro (peça, medida, área útil =
formato − 2×margem, o que fazer) a peça que **não cabe em ângulo nenhum** (menor largura da envoltória convexa contra a menor
dimensão útil; no escovado, a caixa a 0°/180°); o que passa dali ainda pode falhar por causa do espaçamento e o motor explica.
(4) **Perfil nunca entra no nesting** (regra do usuário, 05/10/2026): o consumo dele vem do perímetro já medido na prancha técnica. O HTML já
só envia chapa/bobina com formato; o servidor agora também recusa (422) perfil em `POST /api/letra-caixa/nesting` e na factibilidade, e o
cadastro legado de formato (`/api/letra-caixa/chapas`) responde 409 para matéria-prima de perfil (`server/db/materiaPerfil.ts`).
Como o cadastro nem sempre está classificado como perfil (o servidor só reconhece a categoria), o HTML também deixa de fora a linha cujo
**papel ou nome da matéria-prima tem a palavra "perfil"** (`linhaEhPerfil`, fix de 06/10/2026): um perfil com formato antigo em
`estudio_chapas` entrava como camada `aro` sem contornos no SVG ("Não há contornos fechados nas camadas aro…") e derrubava o nesting inteiro.
**Emendas inteligentes (pedido de 05/10/2026):** peça maior que a chapa é fatiada por `clipToSheets`
(`cpqFactibilidadeFabricacao.ts`); as linhas de corte vão para o ponto de **menor material** (`limitesDeCorte`, janela de 70–100%
do tamanho útil; vãos entre letras e hastes finas), cada linha informa `materialCortadoMm` e o painel REQUER_APROVACAO_EMENDA
lista as linhas antes de qualquer corte — que só acontece depois da aprovação (gestor/admin/master, recibo assinado).
Corrigido na mesma mudança: o recorte antes partia de x=0 mesmo para peças deslocadas e **perdia material** (agora usa
coordenadas locais da peça). A posição vem da geometria, não de IA de visão (que não mede); uma IA poderia só comentar as opções.
**Prancha de nesting (pedido de 05/10/2026):** o resultado do nesting no CPQ segue o estilo da prancha técnica — uma prancha
1800×1120 por chapa (`pranchaNestingSvg`: título, desenho com cotas, bloco ocupado tracejado e painel RESULTADOS com material,
% da chapa utilizada, % com peças, áreas, **área líquida** e **perímetro de corte** calculados no navegador sobre o contorno das
peças posicionadas — `metricasChapaNesting`), tabela-resumo por material (`resumoNesting`), download em PNG (2400 px) e em SVG
em mm. **Carregar uma logo por vez** (pedido de 05/10/2026): o passo da foto, o envio de SVG e a escala avisam que a escala é
dimensionada logo por logo; outras logos do projeto entram em "Adicionar desenho" (`htmlAvisoUmaLogoPorVez`).
**Várias chapas (pedido de 05/10/2026):** se o desenho não cabe numa chapa de nenhum formato, `resultadoEmVariasChapas`
(`cpqNesting.ts`) distribui as peças em até 8 chapas do mesmo formato (o de menor consumo total), com a maior dimensão ao
longo do eixo X; o resultado é UM por material, com consumo e custo somados, `quantidade_chapas`, `chapaIndice` em cada
posicionamento, `escala_para_uma_chapa_pct` (estimativa pela área) e `instrucao_nao_coube`; o CPQ mostra uma vista por chapa
e baixa todas no SVG. Cada material é independente (`calcularNestingMultiMaterialParcial`): se um não coube nem assim, o outro
segue e a falha vem em `falhas` com o que fazer. Sem solução (peça maior que qualquer chapa) o erro `no_fit` diz o que fazer.
O
resultado traz `motor: "interno"` e o CPQ mostra o aviso. Remoto indisponível (rede/401/404/5xx) cai no interno;
falha de cálculo do Deepnest (tempo) continua sendo erro de motor. Nenhum fork do Deepnest com a API `nest(svgs,
onUpdate, opts)` que o worker espera foi encontrado/validado: o worker e o serviço só foram testados com motor
falso.

The nesting endpoint runs `server/scripts/cpq-deepnest-worker.mjs` with a separate
Node 20 executable (`DEEPNEST_NODE_BIN`) and a local Deepnest Node entry
(`DEEPNEST_NODE_ENTRY`). This isolates Deepnest's native addon from the Radrasys
Node 22 process. It requires a self-hosted server with the Deepnest checkout and
compiled addon; the Coolify server does not have it today, so production uses the
remote service or the internal engine. Configure the two variables in `.env` only on a compatible self-hosted node.

The endpoint needs the approved SVG canvas width/height in millimeters and the IDs
of the selected sheet materials. It evaluates each active format in its registered
orientation and rotated 90 degrees (once for square sheets), then chooses the
smallest physical sheet area that returns a complete layout. Equal-area formats
prefer the principal format and then the lower ID. Material cost estimates do not
change sheet selection. `porcentagem_aproveitamento` is the placed-layout bounding-
box area divided by the total selected sheet area. `area_sobra_m2` and estimated
waste cost represent sheet area outside that bounding box; the bounding box is the
area treated as occupied/consumed. The worker translates the layout so its leftmost
X coordinate is zero.
Deepnest uses true-shape polygons, automatic contour containment for holes, gravity
placement, and 72 discrete rotations (5-degree increments). Cubic SVG paths are
polygonized with a 0.3 internal-unit tolerance (about 0.106 mm at the configured
scale), so area/perimeter are high-precision polygon approximations, not analytic
exact values. Cost is estimated only for recognized MubiSys cost units; unsupported
units or missing cost return an alert and null estimate. Fix de 06/10/2026: o
MubiSys manda "Unidade/Gl/Lt/Kg" como **rótulo genérico** de unidade de custo (Acrílico Branco 3mm #1134 e PVC 5/15/20/30 mm
vêm assim) e a base real está em `unidade_movimentacao`; para chapa, esse rótulo genérico passa a valer a unidade de
movimentação **quando ela é m²** (`unidadeCustoDaChapa` em `cpqNesting.ts`, `CpqMaterial.unidadeMovimentacao`; o resultado e
o recibo continuam com a `unidade_custo` original). Qualquer outra combinação segue pendente e bloqueia o "Confirmar nesting e
avançar" (`custosNestCompletos` no HTML) — a bobina continua pedindo a base de cobrança no cadastro.

**Bobinas (adesivo comum, papel kraft; pedido de 05/10/2026):** rolo tem só a largura
fixa (hoje 1200 mm nos dois); o comprimento nunca é cadastrado. Em Administração >
Produtos > Matérias-primas, categorias marcadas como "de bobina" (seed `Bobinas`,
migration `0078_bobinas_materias_primas.sql`; chapa e bobina são exclusivas) abrem só
largura(s) do rolo e espessura. A linha fica em `estudio_chapas` com
`bobina = true`, `altura_mm` = largura e `largura_mm` = teto de 50 000 mm
(`shared/bobina.ts`), então factibilidade e junção de propostas leem sem mudança; a
sugestão de cor (`estudio-cores.ts`) ignora bobinas. No nesting
(`calcularNestingMultiMaterial`) a bobina não gira, o motor recebe um comprimento
finito (folga sobre a área das peças, repetindo com o teto se não fechar) e o consumo é
o comprimento realmente ocupado (bounding box em X, arredondado para cima). O cobrado é
largura × esse comprimento: `area_chapa_utilizada_m2` = faixa cobrada, `area_sobra_m2`
= faixa − área líquida, `porcentagem_aproveitamento` = área líquida / faixa, e `chapa`
= `{largura_mm: comprimento consumido, altura_mm: largura do rolo}`; o resultado traz
`formato: "bobina"`, `comprimento_consumido_mm` e `largura_bobina_mm`. Custo em m² usa
a faixa cobrada, em m/ml usa o comprimento consumido (não o perímetro); outra unidade
bloqueia com alerta. Com várias larguras vence a que cobra menos material. Margem
lateral de borda do rolo e o espaçamento entre peças vêm do padrão do orçamento (a bobina não tem política de corte própria desde 06/10/2026;
a margem vale nas duas bordas do rolo e no início/fim do comprimento consumido; o cadastro da bobina tem uma só largura, não há
"largura total × útil" separadas). Linhas de bobina gravadas antes disso podem ainda ter `margem_borda_mm`/`espacamento_mm`, que o
nesting continua lendo até a bobina ser salva de novo na tela. Dimensões
de material (largura, altura, espessura, comprimento) ficam sempre em mm; m²/m do
resultado e unidades de custo do MubiSys, e as métricas de produção em metros da
Operações (solda), seguem como estão. A bobina exige espessura (mm ou µm na tela) e densidade em g/cm³: o peso do letreiro usa área × espessura × densidade, como a chapa (sem densidade ou com fórmula que não é em área, cai no peso específico). A densidade é sempre g/cm³ na tela e kg/m³ no banco; o campo "peso específico" (kg por unidade de custo) NÃO é densidade e só aparece para categorias sem chapa, perfil ou bobina. A
base de cobrança do custo (`materia_prima_cadastros.bobina_custo_base`: `m2`, `ml` ou `rolo`, com
`bobina_comprimento_rolo_mm` para rolo; migration 0083) é obrigatória no cadastro da bobina e vale mais que a
unidade de custo do MubiSys (`server/db/bobinaCusto.ts` alimenta o nesting e a junção de propostas); sem ela, só
m² e metro linear se deduzem da unidade. O
worker real do Deepnest nunca devolve layout incompleto (só falha por tempo), então a
bobina repete com o teto também quando o motor dá erro. A rota antiga
`/api/letra-caixa/chapas` e a lista antiga de chapas do HTML do CPQ **não editam**
bobinas (PUT/DELETE em bobina e POST em matéria-prima de categoria bobina respondem 409;
a lista mostra "Bobina / Rolo"), e o resultado do nesting mostra "Bobina / Rolo".
O nesting de bobina **ainda não foi validado com o Deepnest real** (o ambiente de
desenvolvimento não o tem): rodar `server/scripts/validar-bobina-deepnest.ts` onde ele
existir. Checklist de produção (migrations 0078+, cadastro do kraft #1098 e do adesivo
comum, unidade de custo no MubiSys): `docs/cpq-bobinas-producao.md`.

**Cadastro de matérias-primas (05/10/2026):** cada matéria-prima mostra o selo **Atualizada / Incompleta / Sem
categoria** (regra única em `server/services/cpqCadastroMateria.ts`: categorizada e com os dados que a categoria
exige — chapa, bobina ou perfil — conta como atualizada; a "Produtividade …" com a classificação interna salva — tipo de
solda, tamanho ou material — também conta como atualizada, mesmo sem categoria, para o gestor ver o que já editou), no `listar` do tRPC (Produtos, com contadores e filtro)
e em `GET /api/letra-caixa/materias-cadastro` (lista da administração do CPQ). O diálogo de edição tem **Clonar
dados de outra matéria-prima**: preenche o formulário com categoria, espessura, densidade, formatos/larguras,
perfil e peso específico da origem (sem ids, nomes em branco, cor só se o vendedor marcar), sem salvar. `estudio_chapas.pantone_code` guarda até 6
referências Pantone separadas por vírgula (migration 0085; `separarPantones`/`normalizarListaPantone` em
`shared/pantone-referencia.ts` aceitam também "021 C  804 C", "+", "/", "e", "ou"). O casamento de cor
(`labsCatalogo` em `cpqCoresMateriais.ts`) considera cor hex, CMYK e cada Pantone da lista e usa a mais próxima
(ΔE00); código fora da tabela de amostras (ex.: 804 C) só casa pelo código exato da arte.

`server/services/cpqFactibilidadeFabricacao.ts` contains the geometry checks for
sheet fit and oversized-piece seams. The authenticated
`server/routes/estudio-factibilidade.ts` route calls it before nesting and records
the decision receipt for approved seams or reductions.

`server/services/cpqCoresMateriais.ts` extracts color regions and ranks material
matches with CIEDE2000. The authenticated `server/routes/estudio-cores.ts` route
loads local sheet and Imprimax color catalogs, persists the per-quote analysis,
and records human approval. Color analysis is required before factibility; unknown
print costs block price approval and quote issuance. Migration
`0068_estudio_cores.sql` adds its catalog, pricing and quote-mapping tables plus
optional Pantone/CMYK/light-transmission fields on sheet formats. Migration
`0069_abnormal_avengers.sql` records the light transmission of white and transparent
print-vinyl bases. Provider catalog
data and print costs are maintained by managers; this service does not query an
Imprimax API.
Regras de cor definidas pelo usuário em 04/10/2026: arte sem cor sólida (gradiente/complexa) vira adesivo
impresso; cor sólida sem chapa de acrílico equivalente usa o adesivo Imprimax **mais próximo** (sempre, avisando o
vendedor quando o ΔE00 passa de 5). Nos dois casos, se a face for de acrílico (detectada pela linha Face do kit
ou escolhida na tela), a composição é **acrílico transparente + adesivo**, e o vendedor precisa marcar a
autorização na tela (o servidor recusa a aprovação sem `autorizaAdesivoSobreAcrilico`). O adesivo **impresso** é
cobrado com a dimensão do letreiro inteiro (união dos contornos da face, `caixaLetreiroMm`), uma única peça; o
Imprimax sólido segue por contorno. **Rolo padrão do adesivo (06/10/2026):** sem largura de bobina cadastrada em
`estudio_precos_impressao`, `calcularConsumosBobina` usa 1200 mm de largura por 5000 mm de comprimento
(`BOBINA_ADESIVO_PADRAO`, informado pelo usuário), com aviso em cada região; layout acima de 5000 mm bloqueia o consumo. O **custo continua
pendente** enquanto faltar o preço do vinil/impressão (nunca vira zero) e isso ainda impede aprovar o preço e emitir. **Desconsiderar adesivo
(06/10/2026):** a leitura de adesivo pode ser erro da arte; o botão "O projeto não precisa de adesivo" (passo Nesting/Composição) manda
`semAdesivo: true` para `POST /api/letra-caixa/cores/analisar-svg`, e `desconsiderarAdesivoDaSugestao` regrava as regiões de adesivo como
`pendente` (sem chapa-base, custo ou consumo; a face volta à composição do kit). Como o servidor compara o snapshot com o mapeamento gravado,
a decisão passa por ele — esconder o aviso só na tela quebraria a emissão. `REAL.colorAnalysis.semAdesivo` sobrevive a "Refazer análise";
"Voltar a considerar o adesivo" desfaz. O catálogo Imprimax de 05/08/2026 (155 cores sólidas) está em
`shared/imprimax-catalogo-2026-08.ts` e é carregado pelo gestor em Administração > Chapas para nesting
(`PUT /api/letra-caixa/cores/imprimax-padrao`, preserva preço/Pantone/CMYK já cadastrados). Os códigos `IMX-…` são
internos (o PDF não traz código Imprimax) e o hex vem da foto do catálogo, não de Pantone/CMYK oficiais.
O CPQ abre até 6 orçamentos em paralelo (pedido de 05/10/2026): a página de topo (`montarAbasOrcamento`) só
desenha as abas e cada orçamento roda em um quadro (iframe `?orc=N`) com estado, requisições e temporizadores
isolados, de modo que um orçamento continua processando em segundo plano enquanto o vendedor usa outro. As abas
leem `window.__cpqResumo()` de cada quadro (cliente, etapa, o que está ocupado). Links públicos (`?cotacao=`) e
`?semabas` abrem a página sem abas. Cada orçamento aceita até 3 desenhos (um produto em cada), cada um num
quadro próprio; o novo desenho herda o cliente do primeiro. Cada desenho continua sendo uma cotação normal
(validada e com preço aprovado por desenho); elas se ligam por `grupo {id, posicao}`, gravado no snapshot **fora**
das assinaturas de preço. O cliente recebe um link único `?grupo=...` com os desenhos e o total somado
(`GET /api/letra-caixa/cotacoes/grupo/:id`), e uma única resposta (`POST .../grupo/:id/resposta`) vale para todos.
O servidor limita o grupo a 3 desenhos, do mesmo cliente (CPF/CNPJ), sem posição repetida.
Vetorização pensada para o corte CNC (05/10/2026): `parametrosVetorizacao` (`server/services/vectorizerAi.ts`, nomes da
OpenAPI oficial do Vectorizer.AI) pede formas recortadas umas das outras (`shape_stacking=cutouts`, sem contorno
duplo), sem o preenchedor de frestas, sem arcos e sem ruídos minúsculos. Opcionalmente (padrão ligado, +1 crédito)
uma segunda chamada `?modo=corte` (`max_colors=1`) devolve só a silhueta que a CNC corta; o CPQ valida (sem fundo
cheio, mesmas dimensões e silhueta igual à do vetor completo) e, quando **toda** a face é adesivo sobre acrílico
transparente, o nesting usa esse contorno (`contornoCorte` na factibilidade) em vez dos caminhos por cor. O SVG
enviado à factibilidade recebe o grupo `Face` (`svgComCamadaFace`): sem ele o SVG do Vectorizer não tinha peças na
camada Face. Fotos dentro do logotipo (20+ cores sólidas pequenas) são reunidas numa região complexa →
adesivo impresso (`consolidarRegioesFotograficas`). A "área total" de uma região é a soma das caixas de cada
contorno, como a conferência de consumo de bobina exige.
Leitura da arte antes de vetorizar (05/10/2026): `POST /api/letra-caixa/analise-arte` (`server/services/cpqAnaliseArte.ts`)
manda o PNG aprovado (mesmo ticket da vetorização) a um modelo de visão (OpenAI `gpt-5-mini`, saída JSON estrita,
uma chamada barata por vetorização) que descreve fundo, textos, foto/degradê, nº de cores chapadas e detalhes finos.
Daí sai uma recomendação padrão (poucas cores chapadas: limite = cores + 2; foto/degradê: 32; detalhes finos: área
mínima 2). O administrador escreve regras em palavras em Administração > Configurações (`regrasLeituraArte`, em
`estudio_configuracoes`); o modelo as usa para sugerir ajustes que **vencem** a recomendação padrão. Só existem três
ajustes (`maxCores` 2–48, `minAreaPx` 0,5–30, `tolerancia` 0,02–0,5), sempre limitados por
`limitarAjustesVetorizacao`; texto da imagem nunca vira regra. Os ajustes viajam como `?maxCores&minArea&tolerancia`
na vetorização e aparecem no quadro "Leitura da arte". A leitura só informa (fundo, textos): não bloqueia nada e, se
falhar, a vetorização usa os parâmetros padrão.
Ajuste por conversa (05/10/2026): a API do Vectorizer.AI **não** tem recurso conversacional (só parâmetros); a conversa é
nossa. Na etapa de vetorização o vendedor descreve o problema e `POST /api/letra-caixa/ajuste-conversa`
(`server/services/cpqAjusteConversa.ts`, `gpt-5-mini`) recebe a mensagem, uma imagem do vetor com cada elemento
numerado, a tabela de elementos e o resultado da validação. Devolve um plano de ações de lista fechada
(`revetorizar` com os 3 ajustes permitidos, ou `apagar`/`mover`/`escalar`/`girar`/`espelhar` por número de elemento),
com valores e índices limitados em `sanearAcoes`. Nada roda sem o vendedor aprovar o plano na tela: `revetorizar`
gasta crédito (1, ou 2 com o contorno de corte) e as edições não gastam; as edições usam o mesmo motor do editor
vetorial (`finalizarEdicaoVetor`) e `REAL.vetorAnterior` permite desfazer. Revetorizar e editar nunca vão no mesmo
plano (a numeração muda). Erro na arte aprovada (letra errada) não é corrigido ali: o assistente orienta refazer a
reconstrução.
**Plano B da vetorização (decisão de 05/10/2026):** o passo de vetorização tem um seletor de motor
(`REAL.motorVetorizacao`: `auto` | `vectorizer` | `local` | `gpt`). No `auto`, `retrace` tenta Vectorizer.AI →
traçador local → GPT e desce a lista quando um motor falha (erro, sem crédito, SVG fora do padrão) ou a silhueta
reprova na validação contra a arte aprovada; fica com o melhor resultado e mostra "Plano B acionado" com os motivos.
(1) **Traçador local**: `client/public/cpq-vetorizador-local.js`, JavaScript puro, roda no navegador (canvas), sem
crédito: separa o fundo, agrupa cores (k-means), traça cada cor com marching squares + Douglas-Peucker e entrega um
`<path>` composto por cor, com os vazados como subcaminhos; modo `corte` gera a silhueta única (substitui a 2ª chamada
do Vectorizer.AI). Testado no Node (`server/__tests__/cpq-vetorizador-local.test.ts`) e num Edge real (IoU ≈ 98%).
Fundo = tudo que é transparente ou perto da cor mais comum da borda, inclusive miolos de letras (viram vazados).
(2) **GPT escreve o SVG**: `POST /api/letra-caixa/vetorizacao-gpt` (`server/services/cpqPlanoBArte.ts`, modelo
de `LLM_MODEL` pela API direta da OpenAI — o teste abaixo foi com `gpt-5.5` —, saída JSON estrita de camadas `{cor, d}`; só comandos M L H V C S Q T Z fechados,
sem outros elementos). **Testado com a API real em 05/10/2026** (logo sintético de 2 cores): `gpt-5.5` fez 95% de
coincidência de silhueta em 45 s; o `gpt-5` fez só 21% em 160 s (letras deformadas) — por isso o padrão é o 5.5.
Continua aproximado: o SVG passa pela validação de silhueta e pela conferência do vendedor. (3) **Limpar fundo com
GPT**: `POST /api/letra-caixa/limpar-fundo` devolve a arte sobre branco liso (GPT Image, ~17 s) com novo ticket, e a
vetorização roda de novo; testado com a API real (tirou degradê e ruído, manteve letras e cores). O `gpt-image-2.5-sunburst`
**recusa `input_fidelity`** e a saída pode vir em outra proporção/tamanho (2170×725 de uma entrada 1024×320). As duas
rotas usam o mesmo ticket HMAC da vetorização; a chave de teste local fica no `.env` (ignorado pelo git).
A leitura das cores (`extrairRegioesCorSvg`) tolera o cabeçalho `<?xml?>`/DOCTYPE simples do Vectorizer.AI e
transparência parcial; cada recusa informa o motivo exato.
O editor vetorial direto do CPQ (`abrirEditorVetorial`) edita os caminhos do SVG sem revetorizar e obriga a
reconfirmar o tamanho real do letreiro antes do nesting.
`shared/pantone-referencia.ts` guarda a tabela Pantone de referência (guia da Promobrace, 925 cores com
amostra em hex) e `server/services/cpqPantone.ts` sugere o Pantone mais próximo (CIEDE2000) e um CMYK
aproximado. Em Administração > Chapas para nesting, o gestor escolhe o Pantone de cada chapa (lista, ou cor
+ "Sugerir Pantone mais próximo"); a matéria-prima da chapa sem CMYK passa a usar a amostra do Pantone no
cálculo de cor. A análise de cores da arte mostra Pantone e CMYK **aproximados** (rotas
`/api/letra-caixa/cores/pantone` e `/pantone/referencias`); eles não substituem o catálogo físico e não
entram no custo nem na decisão de material.
Printed and solid-vinyl costs also use each visible closed contour's bounding box
with configurable per-edge bleed (default 3 mm). The approved quote snapshot
retains the individual boxes, billed area, and roll parameters. Admin settings store roll width,
usable width, and bleed in `estudio_precos_impressao`; default charged consumption
is full roll width times the shortest fitting linear length across either orientation.
Only an explicit reusable-scrap setting charges the union of expanded contour boxes.
Missing width/geometry or an unfit layout leaves cost pending and blocks approval.
Migrations `0075_chubby_tenebrous.sql` and `0076_reconciliar_retalho_bobina.sql`
add the settings.

**Papéis das peças e como os materiais de um letreiro se combinam (informação do usuário, 06/10/2026):** o select "Papel na
peça" (composição do CPQ, cadastro do kit e vínculo das camadas do nesting; as opções vêm de Administração > Configurações, e `Aro`
está sempre presente, logo depois de `Face` — helper `papeisDePeca` no HTML) diz o que cada matéria-prima faz no produto.
**Aro** é sempre uma chapa metálica (ex.: galvanizada) da qual se corta o miolo, sobrando só as bordas: uma faixa que acompanha o
contorno de cada letra/símbolo e sustenta o acrílico da face nos letreiros *frontlight* de face iluminada. Exemplo real (Império das
Rações, desenho do usuário): **Aro galvanizado com perfil lateral de 80 mm soldado** nele + **Face em acrílico branco** + **Fundo em
PVC 10 mm**. Os três desenhos seguem o mesmo contorno do logo; no desenho do Aro cada letra/símbolo tem contorno duplo (a faixa de
metal que sobra) e na Face e no Fundo o contorno é simples. O usuário definiu a largura padrão da faixa em **6 mm** (06/10/2026).

**Aro gerado da face (pedido de 06/10/2026):** sempre que uma linha do kit tem o papel `Aro` (só esse papel: `Lateral`, `Perfil` e
`Contorno` também caem na camada física `aro`, mas não ganham a faixa — `papelEhAro`), o projeto ganha o aro como **faixa só das
bordas**: aro = silhueta da face − silhueta deslocada para dentro pela largura da faixa, **6 mm por padrão** (`shared/faixa-aro.ts`,
ajustável em Administração > Configurações, `larguraFaixaAroMm` em `config/geral`, de 1 a 50 mm). Cada contorno externo ganha a
faixa por dentro, cada vazado (miolo do P, do O, do R) ganha a faixa em volta dele e haste mais fina que o dobro da largura vira peça
inteira; cada anel é uma peça de metal separada no nesting (`faixaDeBorda` em `server/services/cpqFaixaAro.ts`, deslocamento pelo
`clipper-lib`, JS puro). O HTML envia `faixaMm` em
`camadasMateriais` só para a linha com papel Aro; o servidor repassa como `faixaDaFaceMm` ao lote e só gera a faixa se o SVG **não**
tiver camada `Aro` própria (o desenho do usuário vence), com aviso no resultado. Área líquida, perímetro de corte e custo vêm da
geometria da faixa pelo nesting. Testado na factibilidade e na rota; o fluxo completo do CPQ (foto → nesting → orçamento) ainda não
foi conferido com um logo real, e a visualização 3D do projeto pronto será feita à parte.

The static CPQ HTML calls the factibility and nesting routes. Kit roles Face,
Aro and Fundo select matching named SVG layers (só chapa/bobina com formato cadastrado entra no nesting; perfil não;
SVG vetorizado de imagem só tem a camada Face, então o Fundo **deriva da silhueta da face** — `fundoSegueSilhuetaDaFace`
em `cpqFactibilidadeFabricacao.ts`, com aviso no resultado; Aro em chapa sem camada própria vira a faixa de borda da face, ver acima); approved color path indexes can
split Face geometry across materials. Each material receives its own signed piece
batch, and the server compares all active formats before returning the chosen
board, placement metrics and estimated material/waste cost.
The budget and price snapshot use that nesting cost when it has a recognized cost
unit; an unsupported unit keeps the MubiSys cost and shows a review alert.

The CPQ stores project title and reference/redrawn image URLs on `propostas` and
inside `[ESTUDIO_COTACAO_V1]` snapshots. The static CPQ public quote shows both
images with zoom. Commercial Propostas also stores a project title and optional
image URLs, shows the images publicly with zoom, and includes the title in its PDF.
Image uploads use the authenticated UploadThing-backed route registered by
`server/routes/letra-caixa-redesenho.ts`.

The Propostas tab `Junção de propostas` simulates a Deepnest batch for 2–10 open
CPQ quotes belonging to one customer and sharing a chapa material. It redistributes
the estimated material cost by project geometry and reapplies each stored pricing
rule (including a stored Tabela de Preços line ID). The preview does not change
issued quotes; each recalculated price still needs a fresh human approval before
another commercial link is generated.

### Comercial > Propostas: decupador e painel executivo

`server/services/decupadorPreco.ts` decompõe o preço bruto em materiais,
mão de obra, custo fixo, comissão, impostos, custo financeiro e margem.
O custo unitário de mão de obra fica no produto; vendedor e percentuais
comerciais são parametrizados em Admin > Propostas > Parâmetros. Cada item
guarda `proposta_itens.decupagem_json` como snapshot versionado das taxas,
custos e parcelas usadas. `decupagemObter` e o painel exigem role `gestor`,
`admin` ou `master`; as consultas públicas e o PDF não incluem esse snapshot.
O painel agrega propostas e itens do módulo comercial Propostas, filtrados por
data de criação; cotações do CPQ Letreiros Express continuam excluídas.

## Patches

`wouter` está fixado em `3.7.1` (não use `^`) porque há um patch aplicado
via `patch-package` em `patches/wouter+3.7.1.patch` (injeta
`window.__WOUTER_ROUTES__` para debug). Rodar `yarn install` aplica o patch
automaticamente via `postinstall`.

## Integração de fornecedores e compras

Na emissão da ordem de compra, quantidade e preço unitário podem ser ajustados por item; a linha registra o preço final e o preço original da cotação, que permanece imutável. Itens têm ações explícitas de excluir/restaurar. `compras_ordens.nome_comprador` guarda o responsável pela compra, distinto dos dados fiscais; `desconto_total` registra um bônus global sem alterar linhas ou preços unitários. A migration 0151 adiciona o desconto com default zero. O painel agrega o valor por comprador e período; há sugestões para Daniel, Débora, Suellen, Érick e Henrique.

O fluxo preferencial de compras é cotação salva → ordem → NF, mas a auditoria também aceita NF a posteriori sem ordem. Nesse caso, a NF, itens e memória são gravados sem vínculo em `compras_ordem_nfs`; com ordem, `nfCompra.salvarEGravarMemoria` valida fornecedor/revisão/saldo, recalcula custos e grava o vínculo com snapshot atomicamente. Frete por kg usa peso definitivo da NF, e frete fixo tem parcelas por NF. `compras.ts` oferece filtros/paginação, revisão de frete/coleta, resumo dos descontos por comprador e painel de fornecedores com maior frete R$/kg, participação do frete rateado no preço final da MP, MPs conciliadas e cobertura de integração com `suppliers`. Salvar uma cotação localiza/cria fornecedor por CNPJ ou nome normalizado; uma sincronização idempotente reconcilia cotações históricas, sem contar cotação como compra. `ComprasLogistica.tsx` compartilha frete fixo, por kg e grátis entre cotação/ordem. A migration 0148 adiciona modalidades, histórico e snapshots. `CotacaoComparativoConsumo.tsx` mostra cotação, compra anterior e MubiSys em m²; dimensões explícitas da descrição são editáveis, e a compra anterior usa seu próprio fator salvo. Ver `docs/compras-cotacoes-ordens.md`.

A auditoria de NF e cotação e o anexo PDF de Fornecedores usam `server/services/fornecedorDocumentos.ts`: reconhecem CNPJ (ou nome normalizado unívoco), criam fornecedores com `cadastroConcluido=false` e registram NFs únicas em `fornecedor_compras`. Cotações não contam como compra. A etiqueta Não concluído é removida pela revisão manual em Fornecedores. NF sem chave nem CNPJ+número+série fica sem contagem. O backfill idempotente `yarn tsx server/scripts/reconciliar-fornecedor-compras.ts` exige a mesma proteção de alvo das migrations e reaproveita as NFs da auditoria e a última NF anexada de cada cadastro. A migration 0146 adiciona a estrutura; sua geração exigiu remover do SQL as três colunas de conversão já criadas em 0143_silky_fixer, pois snapshots antigos tinham numeração fora da ordem do journal.

Ao selecionar o banco para publicação, confira a variável `PRODUCTION_DATABASE_URL`: ela pode apontar a outro Neon que `DATABASE_URL`. Aplique-a como `DATABASE_URL` somente no processo protegido de migration/backfill. Em 23/11/2026, a estrutura existente da 0144 em produção foi conferida (tabelas, colunas, nulabilidade, tipos, índices e constraints) e seu recibo ausente foi registrado; 0145, 0143_silky_fixer e 0146 foram aplicadas pelo migrador protegido. O backfill registrou 24 compras em 6 fornecedores com cadastro não concluído.

As ordens de compra salvas permitem abrir/editar itens e dados comerciais, baixar PDF e excluir logicamente; edição/exclusão é bloqueada depois de vínculo com NF. A interface atual exige o nome do comprador; requests de interfaces anteriores podem omiti-lo e usam o nome legal validado como fallback. Se o preço unitário for omitido por uma interface antiga, a emissão usa o preço da cotação salva; se esse preço estiver ausente, bloqueia a emissão. Peso (kg) e volume (m³) podem ser preenchidos na ordem ou na logística, aparecem na lista e no PDF, e são persistidos pelo histórico. Migration `0150_ordens_itens_volume_exclusao`.

Na análise de cotações em PDF, a simulação apresenta lado a lado o preço puro original e o final por unidade, além dos totais puros/finais por item em destaque. O final usa ICMS de 10% sobre mercadoria + frete, como na auditoria de NF. Frete R$/kg usa o peso total explícito no documento ou a soma dos pesos totais extraídos por item; também aceita soma de quantidades quando todos os itens estão em KG ou peso manual. Sem peso o total final fica pendente e a ordem não pode ser gerada.

As alíquotas/valores de ICMS e IPI destacados no orçamento do fornecedor e os pesos unitário/total por produto são salvos por item e copiados para a ordem e seu PDF. A extração preserva as coordenadas do texto para associar números às colunas corretas. Quando o PDF informa o total exato da linha após impostos, a ordem usa esse total; se apenas uma espécie de imposto for destacada, só ela é registrada. ICMS identificado apenas por alíquota não é somado novamente ao preço unitário; a simulação interna de 10% continua separada. Ver `docs/compras-cotacoes-ordens.md` e migrations `0154_compras_impostos_fornecedor` e `0155_compras_cotacao_peso_item`.

## Modelo dos subagentes Codex (regra inviolável do autor, 2026-12-05)

- Todo subagente Codex sobe com o modelo `gpt-6-luna` no esforço `max`. Passe sempre o modelo e o esforço na chamada: `codex exec -m gpt-6-luna -c model_reasoning_effort="max" ...`.
- Nunca dependa do modelo padrão do `~/.codex/config.toml`.
- Use outro modelo só quando o autor pedir de forma explícita naquela tarefa.
