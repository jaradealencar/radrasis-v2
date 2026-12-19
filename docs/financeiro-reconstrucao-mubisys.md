# Reconstrução dos relatórios financeiros com dados do MubiSys

## Fontes e método

O painel deve manter três bases separadas:

1. **O.S. e margem do MubiSys**: usar os totais e a margem publicados no relatório de resultado por O.S. ou os campos da O.S. (`valor_total`, `valor_custo` e `valor_margem`). Não recalcular a margem geral como `valor total - descontos - custos`: nos PDFs recebidos, esses campos agregados não fecham por essa conta simples.
2. **Caixa do ERP**: consultar `contas-pagar` e `contas-receber` com `status=TODOS` e `filtrodata=PAGAMENTO`. Somar as baixas individuais em `pagamentos[].valor`, agrupadas por `pagamentos[].data_pagamento`. Manter também a soma de `valor_pagamento` dos títulos retornados, pois um título parcelado pode ter pagamentos em meses diferentes.
3. **Fechamento e conciliação**: preservar os valores do fechamento mensal e da auditoria bancária como fontes próprias. Pagamentos no MubiSys não são extrato bancário; O.S. não é recebimento; e nenhum deles substitui a apuração contábil por competência.

O endpoint de contas aceita os filtros de data `EMISSAO`, `VENCIMENTO` e `PAGAMENTO`; `COMPETENCIA` retorna erro 422. O campo `competencia` existe nos lançamentos, mas não há um filtro direto por ele. Assim, uma reconstrução do DRE por competência ainda exige conferir o campo e o plano de contas contra o fechamento do mês.

## Conferência observada em novembro de 2026

- O total de `valor_pagamento` nas contas a pagar retornadas pelo filtro de novembro é **R$ 486.230,37**, igual às saídas do sistema informadas no fechamento. Usar `status=TODOS` é necessário: uma conta parcialmente baixada aparece como pendente e fica fora de `status=PAGO`.
- O total dos títulos em contas a receber retornados pelo filtro é **R$ 450.295,48**, R$ 3.000,00 abaixo das entradas de R$ 453.295,48 informadas no fechamento.
- As baixas filhas (`pagamentos[]`) das contas a receber somam **R$ 445.295,48** com data de pagamento em novembro. Uma conta contém eventos em meses diferentes, por isso o total do título e o total dos eventos datados no mês não são intercambiáveis.
- A classificação bruta do MubiSys também diverge do ajuste gerencial recebido. Em novembro, a API atribui R$ 281.932,85 a `Administrativo`, enquanto o agrupamento gerencial informado para Administração, Diretoria e Contabilidade soma R$ 151.850,92. A API agrupa `Logística e Expedição` em R$ 29.019,06; o ajuste recebido mantém Expedição Física e Embalagem separado. Não usar a classificação bruta da API como rateio oficial.

Essas diferenças ficam visíveis na seção **Caixa e classificação do MubiSys** do Painel Financeiro. Ela mostra eventos baixados no mês e classificações registradas nos títulos, sem sobrescrever faturamento oficial, DRE, caixa conciliado ou rateio gerencial.

## Resultado final de janeiro a novembro de 2026

No cadastro mensal existem registros de janeiro a outubro, mas a tabela `dre_mensal` não tem linhas importadas. O campo histórico `financeiro_mensal.lucroLiquido` soma **R$ 373.801,00** e coincide com o TL2 (resultado operacional); portanto esse positivo não pode ser apresentado como lucro líquido final. O TL3, definido na tela como resultado depois de dívidas e investimentos, soma **R$ -73.941,00** até outubro.

O fechamento documental de novembro registra lucro líquido de **R$ -32.934,89**. Somando o TL3 de janeiro a outubro a esse fechamento, o resultado final disponível de janeiro a novembro é **R$ -106.875,89**. A tela chama essa medida de resultado final acumulado; não a descreve como DRE anual auditada, porque os fechamentos de janeiro a outubro não estão importados na tabela `dre_mensal`.

Como conferência independente, as baixas recebidas e pagas na API do MubiSys somam, de janeiro a novembro, **R$ 4.393.025,44** e **R$ 4.507.899,84**, respectivamente, saldo de caixa de **R$ -114.874,40**. A diferença de **R$ 7.998,51** em relação ao acumulado pelo fechamento concentra-se em novembro: a API soma R$ 445.295,48 em eventos de recebimento, enquanto o fechamento informa R$ 453.295,48. O valor de eventos exige conciliação e não substitui o resultado final do fechamento.

Os relatórios mensais de resultado das O.S. apresentam margem por ordem, não resultado líquido da empresa. A consulta da API de O.S. por `data_faturamento` também não reproduz os totais dos PDFs; o filtro por aprovação fica mais próximo em alguns meses, mas ainda difere. Não agregar as margens das O.S. como lucro anual nem preencher meses ausentes com esses totais sem confirmar o filtro do relatório.

## O que pode ser preenchido e o que permanece pendente

- A API permite recuperar pagamentos/recebimentos por período e resumir os centros e planos de conta registrados nos títulos. Isso completa uma visão operacional de caixa para meses sem a planilha local.
- A API fornece O.S. e notas fiscais de produto. A consulta de notas fiscais de serviço não existe para a chave/tenant consultada; notas de produto, sozinhas, não representam todo o faturamento.
- Auditoria de banco exige o extrato da conta. O ERP não comprova quais movimentos bancários ficaram sem baixa.
- Rateio histórico e mão de obra por centro não devem ser inferidos dos títulos do ERP. O rateio gerencial passa a ser apurado a partir de dezembro de 2026.
- Para reconstituir o relatório do analista com fidelidade, comparar as linhas do plano de contas e as fórmulas do fechamento completo com pelo menos um mês fechado; os arquivos de fechamento e auditoria que não estão disponíveis na pasta local precisam ser recuperados antes de substituir qualquer valor oficial.

## Relatórios de O.S. já disponíveis nesta conversa

Os relatórios de novembro/dezembro de 2025 e janeiro/fevereiro de 2026 entram no painel como série de O.S. separada do caixa e do DRE. O arquivo `.xls` de março de 2026 entregue é um frameset HTML sem a pasta lateral `*_arquivos`, então não contém as abas de dados e não pode ser tratado como relatório completo.
