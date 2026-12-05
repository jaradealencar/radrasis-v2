---
name: kit-ui-orchestrate
description: >-
  Use ao dividir uma sprint ou demanda do kit-ui entre agentes e coordenar a revisão até o commit. Gatilhos PT-BR: orquestrar agentes, delegar sprint, dividir trabalho, acompanhar subagentes. English keywords: orchestrate agents, delegate a sprint, split implementation work, monitor subagents.
---

# Orquestrar trabalho no kit-ui

Siga P05, P07 e P08 de `STANDARDS.md`. Use esta skill quando a demanda puder ser dividida em tópicos curtos com arquivos disjuntos. Para um trabalho que não se divide ou quando não há agente disponível, implemente diretamente.

## Preparar a delegação — P05

1. Defina o escopo e os critérios de aceite numa sprint ou sub-sprint antes de começar (P02). Consulte `kit_standards`, `kit_usage_guide` e `kit_skills` no MCP kit-ui; use `kit_search`, `kit_get_item` e `kit_install_command` para localizar itens quando a tarefa incluir componentes. Para uma auditoria existente, consulte `kit_adopt_report`.
2. Separe a demanda em tópicos pequenos e independentes. Dê um tópico por agente, liste os arquivos que pode editar e não sobreponha arquivos entre agentes. Informe contexto, resultado esperado, limites e critérios de aceite.
3. Confira `which codex`. Se Codex estiver disponível, prefira `gpt-6-luna` com esforço `max` e use:

   ```sh
   codex exec -m gpt-6-luna -c model_reasoning_effort='"max"' -s workspace-write -C <repo> "<prompt>"
   ```

   Se Codex não estiver disponível, delegue ao agente de nível inferior da própria família, se houver. Sem agente disponível, faça o trabalho diretamente.
4. Meça o limite de agentes simultâneos na hora de lançar: `min(memória livre ÷ custo, nproc − ceil(loadavg) − 2)`, arredondado para baixo, mínimo 1, sem teto fixo. Memória livre = `MemAvailable` − 4 GB − 8 GB se não houver servidor de desenvolvimento rodando. Custo: subagente no mesmo processo 0,3 GB; Codex 1 GB. Conte todos os agentes ativos da máquina, inclusive de outros projetos, e enfileire o excedente. Rode typecheck, build, servidor de desenvolvimento e Playwright um de cada vez: o agente espera o comando pesado do outro, sem reduzir o número de agentes. Dê arquivos disjuntos a cada agente.

## Acompanhar — P07

Ao iniciar a delegação, agende uma conferência recorrente a cada 10 minutos no cron da sessão. Em cada rodada, leia o fim do log de cada agente, confira se o processo ainda está ativo, liste os arquivos alterados e informe o progresso do grupo.

Se um agente não avançar em duas conferências consecutivas, pare a tarefa atual, registre o estado e relance um escopo menor. Ao terminar cada tópico, revise o diff e os arquivos antes de integrá-lo. Apague o agendamento quando todos os agentes terminarem.

## Fechar a sprint

1. Revise o diff completo e confirme que cada arquivo pertence ao escopo. Resolva conflitos com base no comportamento correto e nas convenções do kit.
2. Rode uma vez, em sequência, `yarn typecheck`, `yarn lint` e `yarn build`. Execute E2E focado nos fluxos alterados; evite verificações pesadas em paralelo. Registre agentes, tópicos, arquivos, decisões e resultados no relatório da sprint.
3. Se subir servidor para E2E ou inspeção no navegador, guarde o PID e encerre somente esse processo ao concluir. Para localizar o processo da porta, use `ss -ltnp | grep :<porta>`; não use `pkill -f`. Confira que a porta ficou livre (P08). Em sessões longas, reinicie o servidor de tempos em tempos.
4. Faça commit atômico por mudança lógica, com mensagem em PT-BR no imperativo (`feat(...)`, `fix(...)`, `docs(...)`). Não inclua segredos nem saídas geradas.
5. No relatório da sprint, registre cada agente, tópico, arquivos, andamento, pendências, decisões e resultados dos critérios de aceite.
