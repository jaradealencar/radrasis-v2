---
name: kit-ui-setup
description: "Use ao configurar o kit-ui em um app novo ou existente, instalar skills, ESLint guard, tema e MCP. Gatilhos: configurar kit, iniciar app, setup, init, agents, instalar kit; set up UI kit, initialize app, install skills, register MCP."
---

# Configurar o kit-ui

Execute os comandos a partir da raiz do app. Use `--to <app>` para apontar para outro diretório.

## App novo

1. Inicialize estrutura, tema base, templates, guarda ESLint, bloco `AGENTS.md` e skills de UI:

   ```bash
   node ~/Documentos/dev/kit-ui/bin/kit.mjs init --to <app>
   ```

2. Se a marca estiver definida, use `node ~/Documentos/dev/kit-ui/bin/kit.mjs init --to <app> --brand "#rrggbb"`. Isso configura apenas `--primary`, `--primary-foreground` e `--ring`, em claro e escuro. Não altere os demais tokens do tema.
3. Confira a importação do tema no CSS global conforme o README. No `<html>`, defina `data-density="default"` ou a densidade escolhida (`compact`, `default`, `comfortable`); isso também alcança modais e menus em portais.
4. Use `KitProvider` no layout raiz para o modo de movimento global. Instale `kit-config` se ainda não estiver presente: `node ~/Documentos/dev/kit-ui/bin/kit.mjs add kit-config --to <app>`.
5. `init` já instala as duas skills de UI obrigatórias. Rode `node ~/Documentos/dev/kit-ui/bin/kit.mjs skills install --to <app>` para atualizar/reinstalar quando necessário.

## App existente

1. Atualize o bloco do kit no `AGENTS.md` sem substituir as instruções próprias do app:

   ```bash
   node ~/Documentos/dev/kit-ui/bin/kit.mjs agents --to <app>
   ```

2. Instale as skills obrigatórias de UI:

   ```bash
   node ~/Documentos/dev/kit-ui/bin/kit.mjs skills install --to <app>
   ```

3. Importe a guarda `kitGuard` de `./eslint/kit-guard.mjs` e inclua `...kitGuard` no array de `eslint.config.mjs`. A regra proíbe imports diretos de `@/components/ui/*` fora dos wrappers.
4. Instale `theme` e `kit-config` se faltarem. Configure `data-density` no `<html>` e `KitProvider` no layout raiz. Para definir a marca, use `node ~/Documentos/dev/kit-ui/bin/kit.mjs init --to <app> --brand "#rrggbb"`; revise o diff de `globals.css` e preserve outros estilos do app.

## MCP e conferência

Se o servidor ainda não estiver registrado no agente, configure-o:

```bash
claude mcp add -s user kit-ui -- node ~/Documentos/dev/kit-ui/mcp/server.mjs
codex mcp add kit-ui -- node ~/Documentos/dev/kit-ui/mcp/server.mjs
```

Com o MCP ativo, `kit_skills` mostra as skills registradas e quando usá-las.

Depois da configuração, rode `node ~/Documentos/dev/kit-ui/bin/kit.mjs audit --to <app>` e corrija as violações. Rode também `node ~/Documentos/dev/kit-ui/bin/kit.mjs shadcn sync --check --to <app>` para verificar os originais.

Mantenha `.kit-ui.json` versionado na raiz do app: o instalador registra ali os arquivos e suas versões para `check`, auditoria e sincronização. Não o apague para ocultar divergências.
