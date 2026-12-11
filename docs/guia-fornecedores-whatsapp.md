# Relatório do Guia de Fornecedores: vendedor e WhatsApp

O relatório mensal mostra o vendedor da O.S. válida mais recente de cada cliente. O controle de contato do SDR também aparece por fornecedor e mês: **Pendente** ou **Enviada**. Esse estado fica no banco e é compartilhado entre os usuários do painel. O botão pode ser clicado novamente para voltar a mensagem para pendente. A tabela inclui fornecedores sem telefone e cabe na largura do painel, com nome e cidade truncados quando necessário.

## Validação de WhatsApp

O botão **Validar WhatsApp** consulta a ProxyBox quando o segredo `PROXYBOX_WHATSAPP_API_KEY` está configurado. A consulta não envia mensagens. A API aceita até 50 números por requisição; o painel processa até 100 números por vez e separa lotes. A documentação informa limite padrão de 300 verificações por dia por instância. Endpoint: `POST https://proxybox.com.br/api/whatsapp/v1/contacts/check`, com o cabeçalho `apikey`: <https://proxybox.com.br/docs/api-whatsapp-contatos>.

Sem essa chave (ou se a API falhar), o botão usa a alternativa disponível no sistema: o histórico de status das Campanhas WhatsApp. Uma mensagem **entregue** ou **lida** confirma que aquele número tinha WhatsApp quando a campanha foi processada. Uma falha só confirma ausência de WhatsApp se o detalhe da WTS.Chat disser explicitamente que o número não está registrado. Falhas genéricas e números sem histórico ficam como **Sem histórico**; não são tratados como números sem WhatsApp.

Essa alternativa reaproveita dados já gravados em `campanhas_whatsapp_disparo_itens`; ela não consulta a WTS.Chat novamente e não consegue verificar números nunca contatados. Para uma consulta independente em tempo real, ainda será necessária uma credencial de um provedor de verificação, como a ProxyBox. O resultado e a data da evidência ficam persistidos em `guia_fornecedores_relatorio_status`, por fornecedor e período, e são compartilhados entre os usuários.

## Sincronização do cadastro MubiSys

O botão **Atualizar cadastro MubiSys** percorre todas as páginas do cadastro de clientes e atualiza `mubisys_clientes_cache`. Além dos nomes e do telefone/WhatsApp, o espelho guarda CNPJ/CPF, e-mail e endereço estruturado (logradouro, número, complemento, bairro, CEP, cidade e UF). A razão social já fazia parte do cache e também é atualizada.

Ao terminar a sincronização, o painel associa os dados aos parceiros pelo nome fantasia ou pela razão social normalizados. Para os dados cadastrais, nomes repetidos usam o cadastro de menor ID do MubiSys; o telefone escolhe o menor ID entre os cadastros que têm número válido. A ficha interna do parceiro mostra os dados cadastrais em modo somente leitura; eles não são enviados pela API nem exibidos no site público. Para alterar o dado de origem, atualize o cadastro no MubiSys e sincronize novamente.

Campos vazios ou ausentes no retorno do MubiSys preservam o último valor conhecido no cache. O telefone/WhatsApp do perfil do Guia só muda quando há um telefone válido; sem telefone ou correspondência, o número anterior permanece. O fluxo é paginado e retenta respostas 429 da API.
