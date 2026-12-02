---
name: kit-ui-audit
description: "Obrigatória para auditar um app com os padrões do kit-ui, interpretar violações, corrigir e repetir até não haver erros. Gatilhos: auditoria de UI, verificar padrões, kit audit, shadcn sync; audit UI, standards compliance, fix violations, shadcn sync check."
---

# Auditar um app

Rode os comandos na raiz do app ou informe o diretório com `--to`:

```bash
node ~/Documentos/dev/kit-ui/bin/kit.mjs audit --to <app>
node ~/Documentos/dev/kit-ui/bin/kit.mjs shadcn sync --check --to <app>
```

Leia cada resultado por padrão, arquivo e linha. Consulte o padrão citado em `STANDARDS.md` ou no MCP `kit_standards`; use `kit_search`, `kit_get_item` e `kit_usage_guide` para encontrar o componente e o uso corretos. Corrija a causa no app, rode `audit` novamente e repita até zerar os erros. Trate avisos informados pelo auditor conforme a regra ou registre a razão para mantê-los.

`shadcn sync --check` verifica se os originais em `src/components/ui/` continuam iguais aos registrados. Se houver diferença, identifique a causa; para restaurar originais, sincronize sem `--check`. Não edite `src/components/ui/`: aparência e comportamento ficam nos wrappers de `src/components/kit/` (P06).

## Correções comuns

- **E01 — pastas de rota:** mantenha em `src/app` só arquivos de rota; mova componentes, hooks e helpers para `src/components`, `src/hooks` ou `src/lib`.
- **E02 — tipos:** mova declarações para `src/types/*.d.ts`; mantenha `.d.ts` sem valores de runtime e use `import type`.
- **E03 — constantes:** mova constantes reutilizáveis para `src/const/`, organizadas por contexto.
- **E04 — schemas:** coloque schemas Zod em `src/zod/<contexto>/` (respeite exceção registrada para app existente).
- **E05 — um arquivo por função:** separe funções, hooks, actions e componentes; preserve juntos apenas componentes compostos do shadcn.
- **E06 — pastas contextuais:** agrupe em diretórios curtos como `src/actions/orders/` ou `src/hooks/url-state/`.
- **E07 — componentes:** reutilize o kit e `src/components/shared`; mantenha componentes de contexto em `src/components/<contexto>/`.
- **C03 — sem `any`:** use `unknown`, valide na borda com Zod e estreite o tipo antes de usar.
- **C04 — Suspense:** envolva o menor componente que lê URL ou dados dinâmicos em `<Suspense>` com fallback skeleton. Inclua leituras dinâmicas do servidor; não use `null` nem spinner isolado.
- **I22 — carregamento de rota:** crie `loading.tsx` para cada rota com `PageSkeleton` ou skeleton customizado correspondente à página.
- **P06 — originais intocados:** importe `@/components/kit/*`; recupere originais alterados com `shadcn sync` e faça customizações no wrapper.

Confira também duplicidade de funcionalidade e visual (I23/I24), cores fixas em vez de tokens (I27), link “Voltar” em subpáginas (I25), no máximo dois níveis de cartões (I03) e consistência entre telas do mesmo contexto (I05). Em cada mudança, mantenha o feedback de ação (I08), os submenus com `Collapsible` (I26) e nomes de código em inglês (C05).
