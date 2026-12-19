# Calendário de capacidade do PCP

O PCP tem uma aba **Calendário** com visão semanal de segunda a sexta. Cada linha
representa um setor e cada coluna, um dia útil. Cartões de etapas podem ser
arrastados entre os dias; o sistema grava o novo início, mantém a duração em dias
úteis e recalcula a data final. A data final da ordem não é alterada.

## Limites e unidades

Os limites são configurados por setor e medidos por dia útil. A primeira
configuração fica em zero para indicar que o limite ainda não foi informado;
nesse caso o calendário não calcula ocupação percentual. Os setores principais
são Projeto (projeto), Router, CO₂ e laser fibra (m²), Dobra e Solda (m), Pintura
(peças pintadas), Expedição (caixas) e Impressão de gabarito (m²). Impressão 3D,
adesivo e Montagem também aparecem quando existem nas ordens.

O roteamento automático usa a composição da O.S. e dos snapshots do CPQ:

- Router: ACM, PVC e policarbonato. Perfil de ACM também vai para Router.
- Laser CO₂: chapas de acrílico, papelão e Eucadur. Perfil de acrílico também vai
  para CO₂.
- Laser fibra: chapas galvanizadas, de latão e de inox.
- Dobra de perfil: matérias-primas identificadas como perfil, exceto perfil de
  ACM e perfil de acrílico, que seguem as máquinas indicadas acima.
- Montagem aguarda todas as etapas de corte que existirem na O.S. (Router, CO₂ e
  fibra), além das demais etapas configuradas para aquela ordem.

## Origem das cargas

- Projeto: uma unidade por O.S.; Expedição: duas caixas por O.S.
- Solda e Dobra: perímetro do snapshot CPQ ligado à O.S., usando a soma das
  faixas de produtividade de solda quando disponíveis e, como alternativa, o
  perímetro externo/total registrado no snapshot.
- Pintura: quantidade de peças pintadas na ficha de pintura do CPQ.
- Gabarito: quantidade de materiais de gabarito cobrados em m² no snapshot.
- Corte: a área por máquina é somada pelos materiais do CPQ, usando a área do
  nesting ou a quantidade quando a unidade é m². Se o snapshot antigo não
  identificar os materiais, uma O.S. com uma única máquina de corte usa a área
  geral; em composições mistas, a carga fica pendente para ajuste manual.
- Etapas sem medida no CPQ ficam como **Medida pendente**. Editar a carga cria
  uma substituição manual que as sincronizações seguintes preservam.
- Impressão 3D e Montagem contam uma unidade por O.S.; Adesivo sem área medida
  continua pendente.

Os totais diários distribuem a carga de cada etapa igualmente entre os dias
úteis previstos no intervalo. O calendário mostra quando a soma excede o limite
configurado. Alterações de prazo e carga ficam registradas no histórico do PCP.

## Banco e publicação

A migration `0163_pcp_calendario_capacidade.sql` adiciona os limites por setor,
as cargas previstas e o ID interno do MubiSys na O.S. Ela deve ser aplicada com
`yarn db:migrate` no alvo correto antes de publicar o código. Nunca use
`yarn db:push`.
