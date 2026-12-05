---
name: kit-ui-use
description: "Obrigatória antes de criar ou revisar uma tela, formulário, tabela, modal, hook ou padrão de interface. Acione com: UI, componente, tela, formulário, tabela, modal, hook, design system; use a component, page, form, table, modal, UI hook."
---

# Usar o kit de UI

Antes de criar ou revisar interface, leia as skills `ui-ux-pro-max` e `frontend-design-review` instaladas em `.agents/skills/`. As duas são obrigatórias (I12).

## Encontrar e obter um item

1. Se o MCP `kit-ui` estiver registrado, consulte `kit_search` para localizar o item; use `kit_get_item` para confirmar arquivos e dependências, `kit_usage_guide` para o padrão de uso e `kit_standards` para as regras aplicáveis. `kit_skills` lista as skills disponíveis e `kit_install_command` monta o comando de instalação.
2. Sem MCP, consulte `~/Documentos/dev/kit-ui/CATALOG.md`, `GUIDE.md` e `STANDARDS.md`.
3. Se o item existir, instale na raiz do app: `node ~/Documentos/dev/kit-ui/bin/kit.mjs add <item>`. Reuse-o; não faça uma cópia local.
4. Se o wrapper existente precisar de uma variação, estenda o wrapper central e mantenha a API clara.
5. Se o componente for genérico e não existir, crie-o primeiro no kit conforme o processo de contribuição. Não coloque regra de negócio ou conhecimento de domínio do app no kit.

Importe sempre por `@/components/kit/*`. Nunca importe `@/components/ui/*` no app nem edite `src/components/ui/`: os arquivos dali são originais do shadcn (P06). Aparência e comportamento pertencem aos wrappers em `src/components/kit/`.

## Modos disponíveis nos wrappers

| Alvo | Modo ou prop | Valores resumidos |
| --- | --- | --- |
| Container | `data-density` | `compact`, `default`, `comfortable` |
| `KitProvider` | `motion` | `full`, `off` |
| `Button` | `shape`, `loading`, `loadingLabel`, `leadingIcon`, `density`, `motion` | `shape`: `default`, `pill`, `square`; loading também ativa `aria-busy` |
| `Input` / `Textarea` | `appearance`, `invalid` (`Input` também `density`) | `appearance`: `outline`, `filled`; `invalid`: boolean |
| `Card` | `appearance`, `interactive`, `nesting` | `outlined`, `flat`, `elevated`, `ghost`; `nesting`: `auto`, `off` |
| `Skeleton` | `animation` | `pulse`, `shimmer`, `none` |
| `Progress` | `tone` | `primary`, `success`, `warning`, `destructive` |
| `Dialog` / `DropdownMenu` | `mode` | `Dialog`: `auto`, `dialog`, `drawer`; menu: `auto`, `menu`, `drawer` |
| `Table` / `TableRow` | `appearance`, `interactive` | `appearance`: `bordered`, `plain` |
| `Empty` | `appearance` | `plain`, `bordered` |
| `Carousel` | `indicators` | boolean |

Consulte a tabela atual em `GUIDE.md` se precisar de detalhes. O padrão do app fica em `data-density` no `<html>` e `KitProvider`; não replique modos manualmente.

## Regras ao montar a tela

- I36: logo com lettering próprio e detalhe ligado ao domínio, nunca ícone genérico; proponha 10 alternativas com versão ícone de app e teste em 16 px, claro e escuro.
- I03: no máximo dois níveis de cartões; do terceiro em diante, use divisores com título. Cartão com borda usa o fundo da página.
- I05: mantenha a organização e a posição das ações consistentes entre telas do mesmo contexto; registre o padrão em `docs/design-guide.md`.
- I08: toda ação assíncrona dá feedback; botão com spinner e `aria-busy`, sucesso/erro visível. Modal só fecha após sucesso.
- I23 e I24: procure comportamento existente no kit, em `shared/` e nas telas; reutilize. Não repita a mesma funcionalidade, ação ou informação na página.
- I25: subpágina tem link ou botão “Voltar” visível no topo, com feedback de navegação; não dependa só do navegador.
- I26: submenu de sidebar usa `Collapsible` e `CollapsibleContent` de `@/components/kit/collapsible`; mantenha aberto o grupo da rota atual e não sobrescreva o `overflow`.
- I31: toda mutação usa optimistic update: `useOptimistic` em `startTransition` com a Server Action, reversão e `toast.error` com nova tentativa se falhar, reconciliação com `updateTag`/`revalidatePath`. Valor calculado só pelo servidor (preço, ID) aparece como pendente, não inventado.
- I27: use tokens semânticos para superfície, texto, borda, foco e estado. Cor fixa só quando for o próprio dado; estado também precisa de texto e ícone.
- P09: responda ao autor em BLUF: a primeira linha traz o resultado, a decisão ou a pergunta; depois o contexto necessário, curto. Resultado negativo vem primeiro.
- I32: busca que atualiza a lista ao digitar usa debounce (padrão 300 ms, `SEARCH_PICKER_DEBOUNCE_MS`): o campo não atrasa, só a consulta; termo na URL, cancele a requisição anterior, Enter e limpar disparam na hora, lista anterior fica visível com `aria-busy`.
- P10: se o Chrome não executar, verifique a interface com o Chromium via CLI (`chromium --headless=new --screenshot=...` ou Playwright); sem Chromium instalado, avise antes de baixar.
- C04: envolva o menor trecho que lê URL (`useSearchParams`, `params`, `searchParams`) ou dados dinâmicos (`cookies()`, `headers()`, dado sem `use cache`) em `<Suspense>` com fallback skeleton. Não use `null` ou spinner solto, nem envolva a página toda sem necessidade.
- I22: cada rota tem `loading.tsx` com `PageSkeleton` ou skeleton na forma do conteúdo.
- C05: código e rotas novas em inglês, sem acentos; texto mostrado ao usuário em PT-BR. Rotas existentes em português ficam até uma migração planejada.
