# Relatório do Guia de Fornecedores: vendedor e WhatsApp

O relatório mensal interno do Guia de Fornecedores mostra o vendedor da O.S. válida mais recente registrada para cada cliente. A data de aprovação é usada para ordenar as O.S.; quando ela não está disponível, o mês e o ano do histórico servem de referência. O vendedor aparece como `—` quando não há uma O.S. válida com vendedor informado.

A coluna **WhatsApp** pode ser atualizada pelo botão **Validar WhatsApp**. A consulta não envia mensagem. O Radrasys chama a API da ProxyBox, que verifica até 50 números por requisição; o botão aceita até 100 números por vez e separa a lista em lotes. A API documenta limite padrão de 300 verificações por dia por instância. Os resultados são um retrato do momento da consulta e ficam no `localStorage` do navegador usado no painel. Use o botão novamente para atualizar os resultados.

Para habilitar em desenvolvimento, Vercel ou outro runtime, configure o segredo `PROXYBOX_WHATSAPP_API_KEY`. Sem a chave, os números aparecem como **Não verificado**. A documentação da API descreve `POST https://proxybox.com.br/api/whatsapp/v1/contacts/check` e o cabeçalho `apikey`: <https://proxybox.com.br/docs/api-whatsapp-contatos>.

Essa verificação usa uma API de WhatsApp não oficial. Ela é independente da Ceci.Chat/WTS.Chat usada pelas Campanhas; o fluxo de campanhas deste sistema não tinha uma consulta de existência de conta.
