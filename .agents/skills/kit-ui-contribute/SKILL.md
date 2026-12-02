---
name: kit-ui-contribute
description: >-
  Use quando adicionar ou estender um componente, hook ou padrão reutilizável no kit-ui. Gatilhos PT-BR: contribuir com o kit, adicionar componente ao kit, criar wrapper, registrar item. English keywords: contribute to kit-ui, add a kit component, create a wrapper, register a reusable UI item.
---

# Contribuir com o kit-ui

Use esta skill para incluir no kit uma solução genérica que possa ser reutilizada por mais de um app. Itens que conhecem regras ou dados de um app não entram no kit.

## Fluxo

1. Consulte `CATALOG.md`, `GUIDE.md` e `STANDARDS.md` antes de criar. No MCP kit-ui, use `kit_search` e `kit_get_item` para localizar itens e arquivos, `kit_standards` e `kit_usage_guide` para consultar padrões e uso. `kit_install_command` informa como instalar um item; `kit_skills` lista as skills disponíveis. Para auditoria prévia de um app, use `kit_adopt_report`.
2. Antes de editar, escreva uma sprint ou sub-sprint em `docs/sprints/` com motivo, escopo e critérios de aceite (P02). Registre o resultado no relatório correspondente em `docs/sprints/<sprint>/relatorios/`.
3. Declare o item e seus arquivos em `registry.json`. Mantenha o original do shadcn em `src/components/ui/` sem edição; obtenha-o do registro do shadcn. Implemente a aparência e o comportamento no wrapper correspondente em `src/components/kit/`. Apps importam de `@/components/kit/*`, nunca diretamente de `ui/` (P06).
4. Projete o wrapper para aceitar os modos aplicáveis do kit. Consulte a tabela completa em `GUIDE.md`; principais opções:

   | Modo | Exemplos |
   | --- | --- |
   | Densidade | `data-density`: `compact`, `default`, `comfortable`; props `density` |
   | Movimento | `KitProvider` e alguns wrappers: `motion="full"` ou `motion="off"` |
   | Aparência | `appearance`/`variant`, com opções próprias do wrapper |
   | Comportamento | `mode`, `loading`, `interactive`, `invalid` e opções específicas |

   Preserve o comportamento padrão e tipa as props sem `any`.
5. Coloque tipos em `src/types/*.d.ts`, seguindo E02. Crie uma demo em `src/demos/` que apresente os usos relevantes e os modos do wrapper.
6. Acrescente uma linha no `GUIDE.md` explicando quando usar e como combinar o item. Regere o catálogo:

   ```sh
   node ~/Documentos/dev/kit-ui/bin/kit.mjs catalog
   ```

7. Execute `yarn typecheck`, `yarn lint`, `node ~/Documentos/dev/kit-ui/bin/kit.mjs audit` e um E2E focado no item. Rode `yarn build` quando a mudança introduzir uma rota ou exigir validar o build. Registre os resultados no relatório da sprint.
8. Revise o diff, confirme que `src/components/ui/` continua intacto e faça um commit atômico em PT-BR no imperativo, por exemplo `feat(button): adicionar modo de carregamento`.

## Limites

- Não copie um item existente para criar uma variação; estenda o wrapper central quando a responsabilidade continuar clara.
- Não coloque regras de negócio, DAOs, Server Actions ou conceitos de domínio de app no kit.
- Mantenha texto de interface em PT-BR e nomes de arquivos, funções, tipos e identificadores em inglês.
