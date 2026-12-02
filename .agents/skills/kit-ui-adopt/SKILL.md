---
name: kit-ui-adopt
description: >-
  Use para auditar globalmente um app existente e preparar um plano de adoção ou migração do kit-ui. Também para varrer componentes quase iguais e planejar a consolidação (I39). Gatilhos PT-BR: auditar app existente, adotar kit-ui, plano de migração do kit, componentes duplicados, consolidar componentes, refatorar para reaproveitar. English keywords: audit an existing app, adopt kit-ui, kit migration plan, legacy app assessment, near-duplicate components, consolidate components.
---

# Adotar kit-ui em um app existente

Esta skill gera e analisa um relatório de auditoria. A auditoria é somente leitura; nenhuma migração começa antes de o usuário aprovar o relatório.

## Gerar e conferir o relatório

1. No diretório do app, rode:

   ```sh
   node ~/Documentos/dev/kit-ui/bin/kit.mjs adopt --to .
   ```

   O comando imprime o relatório e não altera o app. Para gravar uma cópia, use `node ~/Documentos/dev/kit-ui/bin/kit.mjs adopt --to . --write`; essa opção grava somente `docs/auditoria-kit.md`.
2. Se o MCP kit-ui estiver disponível, `kit_adopt_report` com o caminho do app devolve o relatório em modo somente leitura. Use `kit_standards` para interpretar os padrões e `kit_search` / `kit_get_item` para mapear itens do catálogo. `kit_usage_guide`, `kit_install_command` e `kit_skills` ajudam a planejar a adoção.
3. Leia o relatório inteiro. Confira manualmente no código os achados mais graves e os itens que podem ser falsos positivos antes de propor mudanças. Examine especialmente violações agrupadas por padrão, originais em `ui/`, candidatos do catálogo e duplicidades.
4. Converta os achados confirmados em sprints ou sub-sprints com motivo, escopo e critérios de aceite, usando os templates do kit. Organize a migração na ordem indicada pelo relatório e delegue tópicos independentes com `kit-ui-orchestrate`.
5. Apresente o relatório e o plano ao usuário. Aguarde aprovação explícita antes de migrar componentes, padrões, tema ou rotas.

## Cuidados de migração

- Mantenha as URLs existentes durante a auditoria. Ao migrar rotas para inglês conforme C05, preserve as URLs antigas com redirecionamentos e inclua essa etapa no plano aprovado.
- Para cada componente genérico que já existe no kit, confira o item com `kit_search` / `kit_get_item` e planeje a instalação pelo comando indicado por `kit_install_command`.
- Para candidatos sem equivalente, avalie se são realmente genéricos; use `kit-ui-contribute` para propor a inclusão no kit. Não mova regras de negócio do app para a biblioteca.
- Registre a decisão de cada achado confirmado, descartado ou adiado no relatório ou na sprint correspondente.

## Varredura de quase-duplicatas (I39)

Somente leitura. Serve para o app que já usa o kit e cresceu: acha componentes, hooks e helpers que fazem quase a mesma coisa e planeja um item único com opções.

1. **Tamanho:** conte os componentes por pasta (`src/components/*/`) para dividir o trabalho.
2. **Frentes paralelas** (agentes de exploração, um por frente, arquivos disjuntos):
   - pastas de operação e catálogo (fluxos do dia a dia);
   - pastas de gestão, relatórios, configurações, login e landing;
   - inventário de `shared/` e `kit/` (o que cada um faz, sobreposição entre eles, item de `shared/` genérico que deveria estar no kit, arquivo do kit editado no app) e lógica repetida em `hooks/`, `lib/` e helpers dentro de componentes.
   Cada frente compara também com `shared/` e `kit/`: código do app que refaz algo que já existe é achado.
3. **Formato de cada grupo:** arquivos (com linhas aproximadas), o que é igual, o que muda (vira prop ou opção), nome do item único, destino e ganho (linhas e consistência). Ordene por ganho e descarte parecidos só por fora.
4. **Onde procurar:** casca de diálogo de formulário e laço de validação (`safeParse`, foco no primeiro erro, toast); cartão de gráfico; dois sistemas de selo de status ou mapas de tom locais; stepper de quantidade; linha de lista com pendente esmaecido e menu de ações; painel CRUD (abrir, editar, remover com confirmação); estado vazio feito à mão; Sheet ou Drawer trocado à mão com `useIsMobile`; skeleton de hidratação repetido; formatação de dinheiro, data e porcentagem e arredondamento de centavos copiados; leitura de movimento reduzido fora do hook.
5. **Destino:** genérico sem domínio → kit-ui primeiro (`kit-ui-contribute`) e instalado com `kit.mjs add`; domínio do app → `src/components/shared/<contexto>`, `src/hooks/` ou `src/lib/`. Nunca edite `ui/`; variação de wrapper vai no wrapper central.
6. **Plano:** uma sprint com sub-sprints por grupo, na ordem de ganho, com as bases primeiro (painel, selo, diálogo) e arquivos disjuntos para paralelizar com `kit-ui-orchestrate`. Deixe de fora o que a próxima fase vai substituir (ex.: stores de mock antes do banco) e diga isso no plano.
7. **Na consolidação:** inconsistências entre as cópias (rótulo, acessibilidade, foco no erro, formato "2×") se resolvem na versão única; registre o padrão no `docs/design-guide.md`.
8. **Verificação por sub-sprint:** `tsc`, `eslint`, `kit.mjs audit` (0 erros) e build; ao fim, E2E das telas tocadas e capturas desktop e celular, claro e escuro.
