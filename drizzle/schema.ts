import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  decimal,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

// ─── ENUMS (Postgres exige tipos nomeados; MySQL permitia enum inline) ───────

export const tipoRegistroEnum = pgEnum("tipo_registro", ["retrabalho", "cnq"]);
export const retrabalhoTipoEnum = pgEnum("retrabalho_tipo", ["INTERNO", "EXTERNO"]);
export const tipoResponsavelEnum = pgEnum("tipo_responsavel", ["operador", "gestor"]);
export const retrabalhoClasseEnum = pgEnum("retrabalho_classe", ["EVITÁVEL", "INEVITÁVEL"]);
export const simNaoEnum = pgEnum("sim_nao", ["sim", "nao"]);
export const routineFrequencyEnum = pgEnum("routine_frequency", ["diaria", "semanal", "quinzenal", "mensal", "esporadico", "daily", "weekly", "monthly", "quarterly", "yearly", "custom"]);
export const routineStatusEnum = pgEnum("routine_status", ["pendente", "em_dia", "atrasada"]);
export const regulationTypeEnum = pgEnum("regulation_type", ["regulamento", "memorando", "politica", "procedimento"]);
export const popAcessoTipoEnum = pgEnum("pop_acesso_tipo", ["visualizacao", "download"]);
export const formaCotacaoEnum = pgEnum("forma_cotacao", ["site", "whatsapp", "telefone", "email"]);
// Vocabulário do Kanban de fretes (client/src/pages/logistica/Solicitacoes.tsx) — mesmo do MySQL/TiDB original.
export const cotacaoStatusEnum = pgEnum("cotacao_status", ["aberta", "cotando", "selecao", "cotada", "enviada", "cancelada"]);
export const tipoPrazoEnum = pgEnum("tipo_prazo", ["uteis", "corridos"]);
export const modalidadeFreteEnum = pgEnum("modalidade_frete", ["cif", "fob"]);
export const auditoriaAcaoEnum = pgEnum("auditoria_acao", ["CRIACAO", "EDICAO", "EXCLUSAO"]);
export const kanbanStatusEnum = pgEnum("kanban_status", ["aguardando", "embalando", "patio", "abandonado"]);
export const acaoCorretivaStatusEnum = pgEnum("acao_corretiva_status", ["aberto", "em_tratamento", "resolvido"]);
export const planoAcaoStatusEnum = pgEnum("plano_acao_status", ["pendente", "em_andamento", "concluido", "monitorando"]);
export const ishikawaCategoriaEnum = pgEnum("ishikawa_categoria", ["maquina", "mao_de_obra", "material", "metodo", "medida", "meio_ambiente"]);
export const prioridadeEnum = pgEnum("prioridade", ["alta", "media", "baixa"]);
export const acao5w2hStatusEnum = pgEnum("acao_5w2h_status", ["pendente", "em_andamento", "concluido"]);
export const alertaTipoEnum = pgEnum("alerta_tipo", ["reincidencia", "meta_excedida", "sem_acao", "prazo_vencido", "novo_retrabalho", "atraso_expedicao", "manual"]);
export const alertaSeveridadeEnum = pgEnum("alerta_severidade", ["info", "aviso", "critico"]);
export const alertaStatusEnum = pgEnum("alerta_status", ["ativo", "lido", "arquivado"]);
export const abcTipoEnum = pgEnum("abc_tipo", ["clientes", "produtos"]);
export const crmCanalEnum = pgEnum("crm_canal", ["whatsapp", "telefone", "email", "visita", "outro", "perdida", "nao_retornou", "esperando_cliente", "garantiu_fechamento", "aguardando_resposta", "relacionamento"]);
export const clienteOverrideStatusEnum = pgEnum("cliente_override_status", ["recorrente", "novo"]);
export const statusValidacaoEnum = pgEnum("status_validacao", ["pendente", "validado", "corrigido_excel"]);
export const turnoEnum = pgEnum("turno", ["manha", "tarde", "noite"]);
export const analiseCurriculoStatusEnum = pgEnum("analise_curriculo_status", ["pendente", "analisando", "concluido", "erro"]);
export const producaoStatusGeralEnum = pgEnum("producao_status_geral", ["nao_iniciado", "em_andamento", "concluido", "atrasado"]);
export const producaoSetorStatusEnum = pgEnum("producao_setor_status", ["nao_iniciado", "em_andamento", "concluido", "atrasado", "bloqueado"]);
export const producaoAlertaTipoEnum = pgEnum("producao_alerta_tipo", ["em_risco", "atrasado", "bloqueado", "dependencia_nao_concluida"]);
export const syncStatusEnum = pgEnum("sync_status", ["SUCESSO", "ERRO", "PENDENTE"]);
// Enums das 13 tabelas que não estavam declaradas no schema (existem no banco real)
export const clienteCadastroStatusEnum = pgEnum("cliente_cadastro_status", ["ativo", "inativo", "prospect"]);
export const crmPropostaStatusEnum = pgEnum("crm_proposta_status", ["prospeccao", "proposta_enviada", "negociacao", "ganho", "perdido", "cancelado"]);
export const cnqTipoEnum = pgEnum("cnq_tipo", ["interno", "externo"]);
export const abcClassificacaoEnum = pgEnum("abc_classificacao", ["A", "B", "C"]);
export const planoAcaoComercialStatusEnum = pgEnum("plano_acao_comercial_status", ["pendente", "em_andamento", "concluido", "cancelado"]);
export const prioridadeComCriticaEnum = pgEnum("prioridade_com_critica", ["baixa", "media", "alta", "critica"]);
export const inteligenciaAcaoTipoEnum = pgEnum("inteligencia_acao_tipo", ["primeira_sem_segunda", "atraso_recompra", "alto_volume_baixa_margem"]);
export const inteligenciaAcaoStatusEnum = pgEnum("inteligencia_acao_status", ["pendente", "concluida", "adiada", "descartada"]);
export const inteligenciaAcaoResultadoEnum = pgEnum("inteligencia_acao_resultado", ["contato_realizado", "sem_resposta", "projeto_futuro", "orcamento_solicitado", "compra", "adiamento", "sem_interesse"]);
export const scoreLeadCnpjEnum = pgEnum("score_lead_cnpj", ["A", "B", "C", "D"]);
export const nivelConfiancaSinalEnum = pgEnum("nivel_confianca_sinal", ["confirmado", "inferencia"]);
export const statusSinalMercadoEnum = pgEnum("status_sinal_mercado", ["novo", "qualificando", "oportunidade", "associado_cliente", "descartado", "expirado"]);
// Jornada de retenção de clientes novos — ver server/services/retencaoClientesNovos.ts.
// Enum mantém d60/d270/d365 (valores antigos, de quando a jornada era de 7 marcos/1 ano —
// Postgres não permite encolher um enum sem recriar o tipo) mas a aplicação só gera/aceita
// mais 4 deles (d16u/d30/d90/d180 — 4 mensagens em 6 meses, decisão do usuário em 24/09/2026).
export const retencaoJornadaEstagioEnum = pgEnum("retencao_jornada_estagio", ["d16u", "d30", "d60", "d90", "d180", "d270", "d365"]);
export const retencaoDisparoStatusEnum = pgEnum("retencao_disparo_status", ["pendente", "disparado", "descartado"]);
export const unidadeConsumoMateriaPrimaEnum = pgEnum("unidade_consumo_materia_prima", ["m2", "ml", "perimetro", "unidade"]);

// Biblioteca de classificação de erros
export const errorLibrary = pgTable("error_library", {
  id: serial("id").primaryKey(),
  code: varchar("code", { length: 20 }).notNull().unique(),
  category: varchar("category", { length: 64 }).notNull(),
  description: text("description").notNull(),
  correction: text("correction").notNull(),
  imageUrl: text("imageUrl"), // URL da imagem de referência (S3)
  imageKey: text("imageKey"), // chave S3
  tipoRegistro: tipoRegistroEnum("tipoRegistro").default("retrabalho").notNull(), // Retrabalho ou Custo da Não-Qualidade
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type ErrorLibraryItem = typeof errorLibrary.$inferSelect;
export type InsertErrorLibraryItem = typeof errorLibrary.$inferInsert;

// Ocorrências de retrabalho
export const retrabalhos = pgTable("retrabalhos", {
  id: serial("id").primaryKey(),
  titulo: varchar("titulo", { length: 256 }),
  osRetrabalhada: varchar("osRetrabalhada", { length: 32 }), // Opcional para CNQ
  osOriginal: varchar("osOriginal", { length: 64 }), // Opcional para CNQ
  data: timestamp("data").notNull(),
  setor: varchar("setor", { length: 64 }).notNull(),
  tipo: retrabalhoTipoEnum("tipo").notNull(),
  custo: decimal("custo", { precision: 10, scale: 2 }).default("0").notNull(),
  frete: decimal("frete", { precision: 10, scale: 2 }).default("0").notNull(),
  total: decimal("total", { precision: 10, scale: 2 }).default("0").notNull(),
  codigoErro: varchar("codigoErro", { length: 20 }),
  responsavel: varchar("responsavel", { length: 128 }),
  tipoResponsavel: tipoResponsavelEnum("tipoResponsavel").default("operador"),
  descricao: text("descricao"),
  classe: retrabalhoClasseEnum("classe").notNull(),
  horasImpacto: decimal("horasImpacto", { precision: 6, scale: 2 }),
  mes: varchar("mes", { length: 20 }),
  tipoRegistro: tipoRegistroEnum("tipoRegistro").default("retrabalho").notNull(), // Retrabalho ou Custo da Não-Qualidade
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});

export type Retrabalho = typeof retrabalhos.$inferSelect;
export type InsertRetrabalho = typeof retrabalhos.$inferInsert;

// Faturamento mensal para cálculo de KPIs
export const faturamento = pgTable("faturamento", {
  id: serial("id").primaryKey(),
  mes: varchar("mes", { length: 20 }).notNull(),
  ano: integer("ano").notNull(),
  valorFaturado: decimal("valorFaturado", { precision: 14, scale: 2 }).notNull(),
  totalPedidos: integer("totalPedidos").notNull().default(0),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
}, (t) => ({
  mesAnoUnique: uniqueIndex("faturamento_mes_ano_unique").on(t.mes, t.ano),
}));
export type Faturamento = typeof faturamento.$inferSelect;
export type InsertFaturamento = typeof faturamento.$inferInsert;

// ─── MÓDULOS DE OPERAÇÕES ────────────────────────────────────────────────────

// Base de Conhecimento
export const knowledgeBase = pgTable("knowledge_base", {
  id: serial("id").primaryKey(),
  title: varchar("title", { length: 256 }).notNull(),
  content: text("content").notNull(),
  category: varchar("category", { length: 64 }).notNull(), // Comercial, Administrativo, Financeiro, Produção
  subcategory: varchar("subcategory", { length: 64 }),
  keywords: text("keywords"), // comma-separated
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type KnowledgeItem = typeof knowledgeBase.$inferSelect;
export type InsertKnowledgeItem = typeof knowledgeBase.$inferInsert;

// Fornecedores
export const suppliers = pgTable("suppliers", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 128 }).notNull(),
  company: varchar("company", { length: 128 }),
  category: varchar("category", { length: 64 }).notNull(),
  supplies: text("supplies"), // insumos oferecidos
  contact: varchar("contact", { length: 128 }),
  phone: varchar("phone", { length: 32 }),
  email: varchar("email", { length: 128 }),
  paymentTerms: text("paymentTerms"),
  notes: text("notes"),
  active: simNaoEnum("active").default("sim").notNull(),
  createdByNome: varchar("createdByNome", { length: 128 }), // nome do usuário que cadastrou
  updatedByNome: varchar("updatedByNome", { length: 128 }), // nome do último editor
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  // NF-e do fornecedor (upload de PDF e dados extraídos automaticamente)
  nfeCnpj: varchar("nfe_cnpj", { length: 32 }), // CNPJ extraído da NF-e
  nfeRazaoSocial: varchar("nfe_razao_social", { length: 256 }), // razão social extraída
  nfeNomeFantasia: varchar("nfe_nome_fantasia", { length: 256 }), // nome fantasia extraído
  nfeNumero: varchar("nfe_numero", { length: 64 }), // número da NF-e
  nfeSerie: varchar("nfe_serie", { length: 32 }), // série da NF-e
  nfeChaveAcesso: varchar("nfe_chave_acesso", { length: 64 }), // chave de acesso da NF-e
  nfeArquivoNome: varchar("nfe_arquivo_nome", { length: 256 }), // nome do arquivo enviado
  nfeArquivoKey: varchar("nfe_arquivo_key", { length: 256 }), // chave do arquivo no UploadThing
  nfeArquivoUrl: varchar("nfe_arquivo_url", { length: 512 }), // URL do arquivo no UploadThing
  nfeUltimaAtualizacao: timestamp("nfe_ultima_atualizacao"), // quando a NF-e foi lida pela última vez
  cadastroConcluido: boolean("cadastro_concluido").default(true).notNull(),
}, table => ({
  nfeCnpjIdx: index("suppliers_nfe_cnpj_idx").on(table.nfeCnpj),
}));
export type Supplier = typeof suppliers.$inferSelect;
export type InsertSupplier = typeof suppliers.$inferInsert;

export const fornecedorCompras = pgTable("fornecedor_compras", {
  id: serial("id").primaryKey(),
  fornecedorId: integer("fornecedor_id").notNull().references(() => suppliers.id, { onDelete: "restrict" }),
  documento: varchar("documento", { length: 128 }).notNull(),
  numero: varchar("numero", { length: 64 }),
  serie: varchar("serie", { length: 32 }),
  dataEmissao: varchar("data_emissao", { length: 32 }),
  valorProdutos: decimal("valor_produtos", { precision: 14, scale: 2 }),
  origem: varchar("origem", { length: 32 }).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, t => ({
  documentoUq: uniqueIndex("fornecedor_compras_documento_uq").on(t.documento),
  fornecedorIdx: index("fornecedor_compras_fornecedor_idx").on(t.fornecedorId),
}));

// Rotinas
export const routines = pgTable("routines", {
  id: serial("id").primaryKey(),
  title: varchar("title", { length: 256 }).notNull(),
  description: text("description"),
  frequency: routineFrequencyEnum("frequency").notNull().default("semanal"),
  assignedTo: varchar("assignedTo", { length: 128 }),
  startDate: timestamp("startDate"),
  nextDue: timestamp("nextDue"),
  lastDone: timestamp("lastDone"),
  calendarDates: text("calendarDates"), // JSON array de datas ISO para esporádico
  status: routineStatusEnum("status").default("pendente").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type Routine = typeof routines.$inferSelect;
export type InsertRoutine = typeof routines.$inferInsert;

// Regulamentos e Memorandos
export const regulations = pgTable("regulations", {
  id: serial("id").primaryKey(),
  title: varchar("title", { length: 256 }).notNull(),
  type: regulationTypeEnum("type").notNull(),
  content: text("content").notNull(),
  version: varchar("version", { length: 16 }).default("1.0"),
  active: simNaoEnum("active").default("sim").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type Regulation = typeof regulations.$inferSelect;
export type InsertRegulation = typeof regulations.$inferInsert;

// POPs — Procedimentos Operacionais Padrão
export const pops = pgTable("pops", {
  id: serial("id").primaryKey(),
  code: varchar("code", { length: 32 }).notNull().unique(), // ex: POP-001
  title: varchar("title", { length: 256 }).notNull(),
  sector: varchar("sector", { length: 64 }).notNull(),
  objective: text("objective"),
  steps: text("steps").notNull(), // JSON array of steps
  responsible: varchar("responsible", { length: 128 }),
  version: varchar("version", { length: 16 }).default("1.0"),
  active: simNaoEnum("active").default("sim").notNull(),
  attachments: text("attachments"), // JSON array de URLs de imagens
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type Pop = typeof pops.$inferSelect;
export type InsertPop = typeof pops.$inferInsert;

// Registro de acessos e downloads de POPs
export const popAcessos = pgTable("pop_acessos", {
  id: serial("id").primaryKey(),
  popId: integer("popId").notNull(),
  popCode: varchar("popCode", { length: 32 }).notNull(),
  popTitle: varchar("popTitle", { length: 256 }).notNull(),
  usuarioNome: varchar("usuarioNome", { length: 128 }).notNull(),
  usuarioEmail: varchar("usuarioEmail", { length: 256 }),
  tipo: popAcessoTipoEnum("tipo").notNull().default("visualizacao"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type PopAcesso = typeof popAcessos.$inferSelect;
export type InsertPopAcesso = typeof popAcessos.$inferInsert;

// Comentários e notas por artigo da Base de Conhecimento
export const knowledgeComments = pgTable("knowledge_comments", {
  id: serial("id").primaryKey(),
  knowledgeId: integer("knowledgeId").notNull(),
  author: varchar("author", { length: 128 }).notNull().default("Equipe"),
  content: text("content").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type KnowledgeComment = typeof knowledgeComments.$inferSelect;
export type InsertKnowledgeComment = typeof knowledgeComments.$inferInsert;

// ─── MÓDULO COMERCIAL ──────────────────────────────────────────────────────

// Seções editáveis da Tabela de Preços (páginas 1-3 do PDF)
export const priceTableSections = pgTable("price_table_sections", {
  id: serial("id").primaryKey(),
  page: integer("page").notNull(), // 1, 2 ou 3 (editável) | 4, 5 (consulta)
  sectionOrder: integer("sectionOrder").notNull().default(0),
  sectionTitle: varchar("sectionTitle", { length: 256 }).notNull(),
  contentJson: text("contentJson").notNull(), // JSON com linhas da tabela
  notes: text("notes"), // observações em texto livre
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type PriceTableSection = typeof priceTableSections.$inferSelect;
export type InsertPriceTableSection = typeof priceTableSections.$inferInsert;

// ─── METADADOS DA TABELA DE PREÇOS ──────────────────────────────────────────
export const priceTableMeta = pgTable("price_table_meta", {
  id: serial("id").primaryKey(),
  versao: varchar("versao", { length: 16 }).notNull().default("001"),
  dataModificacao: timestamp("dataModificacao").defaultNow().notNull(),
  descricao: text("descricao"),
});
export type PriceTableMeta = typeof priceTableMeta.$inferSelect;

// ─── HISTÓRICO DE VERSÕES DA TABELA DE PREÇOS ───────────────────────────────
export const priceTableHistory = pgTable("price_table_history", {
  id: serial("id").primaryKey(),
  versao: varchar("versao", { length: 16 }).notNull(),
  sectionId: integer("sectionId").notNull(),
  sectionTitle: varchar("sectionTitle", { length: 256 }),
  autor: varchar("autor", { length: 128 }).default("sistema"),
  campoAlterado: varchar("campoAlterado", { length: 64 }),
  valorAnterior: text("valorAnterior"),
  valorNovo: text("valorNovo"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type PriceTableHistory = typeof priceTableHistory.$inferSelect;
export type InsertPriceTableHistory = typeof priceTableHistory.$inferInsert;
// Afiliação explícita entre faixa de preço e produtos do espelho MubiSys.
// Os IDs externos não têm FK porque o catálogo pode ser reimportado.
// Cada se??o de Clientes Antigos ? pareada explicitamente ? se??o equivalente
// de Novo Cliente. As afilia??es ficam no par, portanto s?o compartilhadas.
export const priceTableBlockPairs = pgTable("price_table_block_pairs", {
  id: serial("id").primaryKey(),
  principalSectionId: integer("principal_section_id").notNull().references(() => priceTableSections.id, { onDelete: "cascade" }),
  novoClienteSectionId: integer("novo_cliente_section_id").notNull().references(() => priceTableSections.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, table => ({
  principalSectionIdx: uniqueIndex("price_table_block_pairs_principal_section_idx").on(table.principalSectionId),
  novoClienteSectionIdx: uniqueIndex("price_table_block_pairs_novo_cliente_section_idx").on(table.novoClienteSectionId),
}));
export type PriceTableBlockPair = typeof priceTableBlockPairs.$inferSelect;

// IDs externos n?o t?m FK porque o cat?logo do MubiSys pode ser reimportado.
export const priceTableAffiliations = pgTable("price_table_affiliations", {
  id: serial("id").primaryKey(),
  blockPairId: integer("block_pair_id").notNull().references(() => priceTableBlockPairs.id, { onDelete: "cascade" }),
  mubisysProdutoId: integer("mubisys_produto_id").notNull(),
  // null = produto inteiro; lista preenchida = somente os modelos selecionados.
  mubisysModeloIds: jsonb("mubisys_modelo_ids").$type<number[] | null>(),
  nomeProduto: varchar("nome_produto", { length: 256 }).notNull(),
  categoria: varchar("categoria", { length: 128 }),
  createdBy: varchar("created_by", { length: 128 }),
  updatedBy: varchar("updated_by", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, table => ({
  pairProdutoIdx: uniqueIndex("price_table_affiliations_pair_produto_idx").on(table.blockPairId, table.mubisysProdutoId),
  produtoIdx: index("price_table_affiliations_produto_idx").on(table.mubisysProdutoId),
}));
export type PriceTableAffiliation = typeof priceTableAffiliations.$inferSelect;
export type InsertPriceTableAffiliation = typeof priceTableAffiliations.$inferInsert;

export const priceTableAffiliationHistory = pgTable("price_table_affiliation_history", {
  id: serial("id").primaryKey(),
  blockPairId: integer("block_pair_id").notNull().references(() => priceTableBlockPairs.id, { onDelete: "cascade" }),
  action: varchar("action", { length: 16 }).notNull(),
  beforeJson: text("before_json"),
  afterJson: text("after_json"),
  actor: varchar("actor", { length: 128 }).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, table => ({
  pairDataIdx: index("price_table_affiliation_history_pair_data_idx").on(table.blockPairId, table.createdAt),
}));
export type PriceTableAffiliationHistory = typeof priceTableAffiliationHistory.$inferSelect;
export type InsertPriceTableAffiliationHistory = typeof priceTableAffiliationHistory.$inferInsert;
// Configuração comercial e produtividades de solda por modelo do MubiSys.
// Cada modelo mantém IDs de faixa independentes para clientes antigos e novos;
// IDs externos do catálogo não são FKs porque o espelho pode ser reimportado.
export const priceTableModelMappings = pgTable("price_table_model_mappings", {
  id: serial("id").primaryKey(),
  mubisysProdutoId: integer("mubisys_produto_id").notNull(),
  mubisysModeloId: integer("mubisys_modelo_id").notNull(),
  produtividadeIds: jsonb("produtividade_ids").$type<number[]>().notNull().default([]),
  produtividadeObservacao: text("produtividade_observacao"),
  principalPriceId: integer("principal_price_id"),
  novoClientePriceId: integer("novo_cliente_price_id"),
  updatedBy: varchar("updated_by", { length: 128 }),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, table => ({
  produtoModeloIdx: uniqueIndex("price_table_model_mappings_produto_modelo_idx").on(table.mubisysProdutoId, table.mubisysModeloId),
}));
export type PriceTableModelMapping = typeof priceTableModelMappings.$inferSelect;
export type InsertPriceTableModelMapping = typeof priceTableModelMappings.$inferInsert;


export const produtos = pgTable("produtos", {
  id: serial("id").primaryKey(),
  mubisysProdutoId: integer("mubisysProdutoId").notNull(),
  mubisysModeloId: integer("mubisysModeloId").notNull(),
  nome: varchar("nome", { length: 256 }).notNull(),
  categoria: varchar("categoria", { length: 128 }),
  ativo: boolean("ativo").default(true).notNull(),
  // Percentual do custo fixo (overhead) que reflete sobre o custo de
  // matéria-prima do produto — ex: 30 = custo final de MP é multiplicado
  // por 1,30. Definido manualmente pelo usuário, não vem do MubiSys.
  percentualCustoFixo: decimal("percentualCustoFixo", { precision: 6, scale: 2 }).notNull().default("0"),
  // Custo direto de mão de obra por unidade do produto. NULL significa que
  // ainda não foi levantado; decupagem não pode assumir custo zero.
  custoMaoObra: decimal("custoMaoObra", { precision: 12, scale: 2 }),
  // ID de uma linha (MarginRow.id) ou regra (ConfigItem.id) da Tabela de
  // Preços (ver shared/price-table.ts e server/integrations/priceTableIds.ts)
  // — aponta a margem que esse produto deve seguir. Não é FK (o id vive
  // dentro do contentJson de price_table_sections, não em tabela própria) e
  // não há resolução automática de faixa/coluna ainda — decisão do usuário
  // 28/09/2026.
  idPrecificacao: integer("idPrecificacao"),
  // Prazo de fabricação em dias úteis — usado na Proposta pra mostrar o
  // prazo do item mais lento entre os selecionados (decisão do usuário
  // 28/09/2026, ver produtoItensProposta).
  prazoFabricacaoDiasUteis: integer("prazoFabricacaoDiasUteis"),
  // Link do Instagram do produto (ex: peça pronta, referência visual) —
  // aparece clicável na Proposta pública.
  instagramUrl: text("instagramUrl"),
  observacao: text("observacao"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type Produto = typeof produtos.$inferSelect;
export type InsertProduto = typeof produtos.$inferInsert;

// Composição de matéria-prima de um produto (equivalente à aba "Matéria
// prima" do cadastro de produto no MubiSys).
export const produtoComposicaoMateriais = pgTable("produto_composicao_materiais", {
  id: serial("id").primaryKey(),
  produtoId: integer("produtoId").notNull().references(() => produtos.id, { onDelete: "cascade" }),
  mubisysMateriaPrimaId: integer("mubisysMateriaPrimaId").notNull(),
  materialNome: varchar("materialNome", { length: 256 }).notNull(),
  // Linhas sem variação são comuns ao modelo; linhas com id são consumos
  // específicos de uma variação comercial do MubiSys.
  mubisysVariacaoId: integer("mubisysVariacaoId"),
  variacaoNome: varchar("variacaoNome", { length: 256 }),
  variacaoPadrao: boolean("variacaoPadrao").notNull().default(false),
  unidadeConsumo: unidadeConsumoMateriaPrimaEnum("unidadeConsumo").notNull(),
  quantidade: decimal("quantidade", { precision: 12, scale: 4 }).notNull().default("0"),
  ordem: integer("ordem").notNull().default(0),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
}, (table) => ({
  produtoIdx: index("produto_composicao_materiais_produtoId_idx").on(table.produtoId),
}));
export type ProdutoComposicaoMaterial = typeof produtoComposicaoMateriais.$inferSelect;
export type InsertProdutoComposicaoMaterial = typeof produtoComposicaoMateriais.$inferInsert;

// Kit: outros produtos (já cadastrados aqui) que acompanham a venda deste
// produto — ex: vende o letreiro, vai junto o gabarito e a fita dupla-face.
export const produtoKitItens = pgTable("produto_kit_itens", {
  id: serial("id").primaryKey(),
  produtoId: integer("produtoId").notNull().references(() => produtos.id, { onDelete: "cascade" }),
  produtoAssociadoId: integer("produtoAssociadoId").notNull().references(() => produtos.id, { onDelete: "cascade" }),
  quantidade: decimal("quantidade", { precision: 12, scale: 4 }).notNull().default("1"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  produtoIdx: index("produto_kit_itens_produtoId_idx").on(table.produtoId),
}));
export type ProdutoKitItem = typeof produtoKitItens.$inferSelect;
export type InsertProdutoKitItem = typeof produtoKitItens.$inferInsert;

// Classificação e dados técnicos locais das matérias-primas do MubiSys.
// Nome, custo e unidade continuam vindo do catálogo remoto; categoria,
// espessura, densidade e formatos de chapa são mantidos pelo Radrasys.
export const materiaPrimaCategorias = pgTable("materia_prima_categorias", {
  id: serial("id").primaryKey(),
  nome: varchar("nome", { length: 128 }).notNull().unique(),
  usaDadosChapa: boolean("usa_dados_chapa").notNull().default(false),
  usaDadosBobina: boolean("usa_dados_bobina").notNull().default(false),
  usaDadosPerfil: boolean("usa_dados_perfil").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
export type MateriaPrimaCategoria = typeof materiaPrimaCategorias.$inferSelect;
export type InsertMateriaPrimaCategoria = typeof materiaPrimaCategorias.$inferInsert;

export const materiaPrimaCadastros = pgTable("materia_prima_cadastros", {
  mubisysMateriaPrimaId: integer("mubisys_materia_prima_id").primaryKey(),
  categoriaId: integer("categoria_id").references(() => materiaPrimaCategorias.id, { onDelete: "restrict" }),
  espessuraMm: decimal("espessura_mm", { precision: 10, scale: 3 }),
  densidadeKgM3: decimal("densidade_kg_m3", { precision: 12, scale: 4 }),
  // Peso por unidade de consumo (a unidade de custo do MubiSys: kg/m², kg/m, kg/un...), para matérias-primas que não são chapa nem perfil.
  pesoEspecificoKg: decimal("peso_especifico_kg", { precision: 12, scale: 4 }),
  // Dimensões da barra de perfil (seção e comprimento), necessárias para calcular o peso com a densidade.
  // Formato da seção: define a fórmula da área (tubo oco, cantoneira em L ou barra maciça).
  perfilFormato: varchar("perfil_formato", { length: 16 }).default("tubo").notNull(),
  perfilAlturaMm: decimal("perfil_altura_mm", { precision: 10, scale: 3 }),
  perfilLarguraMm: decimal("perfil_largura_mm", { precision: 10, scale: 3 }),
  perfilComprimentoMm: decimal("perfil_comprimento_mm", { precision: 12, scale: 3 }),
  // Bobina: como o custo do MubiSys é cobrado ("m2", "ml" ou "rolo"); o MubiSys nem sempre traz unidade de área/comprimento.
  bobinaCustoBase: varchar("bobina_custo_base", { length: 8 }),
  // Bobina cobrada "por rolo": comprimento total do rolo em mm, para converter o custo do rolo em consumo.
  bobinaComprimentoRoloMm: decimal("bobina_comprimento_rolo_mm", { precision: 14, scale: 3 }),
  // Política de corte no nesting (chapa e bobina): processo (laser/router/plasma/faca), rotação permitida (livre, quadrantes, veio
  // 0°/180°, fixa) e espaçamento/margem próprios. Nulo = padrão do processo ou do orçamento (ver shared/politica-corte.ts).
  processoCorte: varchar("processo_corte", { length: 12 }),
  rotacaoPermitida: varchar("rotacao_permitida", { length: 12 }).default("livre").notNull(),
  espacamentoMm: decimal("espacamento_mm", { precision: 6, scale: 2 }),
  margemBordaMm: decimal("margem_borda_mm", { precision: 6, scale: 2 }),
  // Só para as matérias-primas "Produtividade …" (ver shared/produtividade-solda.ts): até 3 tipos de solda (fixação), o tamanho
  // (menor ou igual / maior que 11 cm) e os materiais a que a solda se aplica. Vazio = ainda não classificada.
  produtividadeTiposSolda: text("produtividade_tipos_solda").array().notNull().default([]),
  // LEGADO (um tamanho só): substituído por produtividade_tamanhos na migration 0092, que copiou os valores. Nada mais lê nem grava
  // esta coluna; ela só continua aqui para o deploy não derrubar a versão anterior e será removida na migration seguinte.
  produtividadeTamanho: varchar("produtividade_tamanho", { length: 12 }),
  produtividadeTamanhos: text("produtividade_tamanhos").array().notNull().default([]),
  produtividadeMateriais: text("produtividade_materiais").array().notNull().default([]),
  // Estilo do letreiro (06/10/2026), marcação múltipla em cada grupo. Os aros só valem junto de "frontlight"; o servidor limpa os aros sem ele.
  produtividadeCategorias: text("produtividade_categorias").array().notNull().default([]),
  produtividadeAros: text("produtividade_aros").array().notNull().default([]),
  produtividadeFormatos: text("produtividade_formatos").array().notNull().default([]),
  produtividadeFundos: text("produtividade_fundos").array().notNull().default([]),
  // Appearance for CPQ/3D rendering. The image is a visual reference, not a calibrated PBR map.
  aparenciaModo: varchar("aparencia_modo", { length: 16 }).notNull().default("nao_informada"),
  aparenciaCorHex: varchar("aparencia_cor_hex", { length: 7 }),
  aparenciaCorDescricao: text("aparencia_cor_descricao"),
  texturaImagemUrl: text("textura_imagem_url"),
  texturaImagemKey: varchar("textura_imagem_key", { length: 255 }),
  texturaDescricao: text("textura_descricao"),
  renderTransparenciaTipo: varchar("render_transparencia_tipo", { length: 16 }),
  renderTransmissaoLuzPct: decimal("render_transmissao_luz_pct", { precision: 5, scale: 2 }),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
export type MateriaPrimaCadastro = typeof materiaPrimaCadastros.$inferSelect;
export type InsertMateriaPrimaCadastro = typeof materiaPrimaCadastros.$inferInsert;

// Treino da escolha automática de "Produtividade Solda …" no CPQ (ver server/services/cpqSoldaProdutividade.ts).
// Regra: condições (nulo/vazio = qualquer) que, batendo com o orçamento, fixam a produtividade escolhida; vence a pontuação automática.
export const cpqSoldaRegras = pgTable("cpq_solda_regras", {
  id: serial("id").primaryKey(),
  nome: varchar("nome", { length: 160 }).notNull(),
  ativa: boolean("ativa").notNull().default(true),
  prioridade: integer("prioridade").notNull().default(0),
  material: varchar("material", { length: 16 }),
  tipoProduto: varchar("tipo_produto", { length: 80 }),
  /** Conjunto exato de tipos de fixação (ver shared/produtividade-solda.ts); nulo = qualquer. */
  fixacaoTipos: text("fixacao_tipos").array(),
  /** Palavras que precisam aparecer no título do produto. */
  palavrasTitulo: text("palavras_titulo").array().notNull().default([]),
  faixa: varchar("faixa", { length: 12 }),
  mubisysMateriaPrimaId: integer("mubisys_materia_prima_id").notNull(),
  criadaPorNome: varchar("criada_por_nome", { length: 160 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, t => ({
  ativaPrioridadeIdx: index("cpq_solda_regras_ativa_prioridade_idx").on(t.ativa, t.prioridade),
}));
export type CpqSoldaRegra = typeof cpqSoldaRegras.$inferSelect;

// Correções: o vendedor trocou a produtividade sugerida. O gestor revisa e pode transformar a correção numa regra.
export const cpqSoldaCorrecoes = pgTable("cpq_solda_correcoes", {
  id: serial("id").primaryKey(),
  cotacaoRef: varchar("cotacao_ref", { length: 80 }),
  faixa: varchar("faixa", { length: 12 }).notNull(),
  /** Contexto do orçamento no momento da troca: título, tipo, material, fixação, perímetro e elementos da faixa. */
  contextoJson: jsonb("contexto_json").$type<Record<string, unknown>>().notNull(),
  sugeridaMateriaPrimaId: integer("sugerida_materia_prima_id"),
  escolhidaMateriaPrimaId: integer("escolhida_materia_prima_id").notNull(),
  nota: varchar("nota", { length: 500 }),
  /** pendente | virou_regra | descartada */
  status: varchar("status", { length: 16 }).notNull().default("pendente"),
  regraId: integer("regra_id").references(() => cpqSoldaRegras.id, { onDelete: "set null" }),
  usuarioNome: varchar("usuario_nome", { length: 160 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, t => ({
  statusDataIdx: index("cpq_solda_correcoes_status_data_idx").on(t.status, t.createdAt),
}));
export type CpqSoldaCorrecao = typeof cpqSoldaCorrecoes.$inferSelect;

// ─── PROPOSTA (cotação gerada a partir do catálogo de Produtos) ────────────
// Diferente de `crm_propostas` (tabela órfã, nunca usada — o CRM de
// Propostas hoje lê orçamentos ao vivo do MubiSys, sem lista de itens). Esta
// é uma cotação nova, montada aqui escolhendo produtos já cadastrados
// (decisão do usuário 28/09/2026), com link público (token) pro cliente ver,
// ligar/desligar item e simular o valor.
export const propostaStatusEnum = pgEnum("proposta_status", ["aberta", "aceita", "recusada", "expirada"]);

// Cadastro comercial local: nome vinculado às propostas e taxa de comissão
// versionada no snapshot de cada item ao calcular a decupagem.
export const vendedoresComerciais = pgTable("vendedores_comerciais", {
  id: serial("id").primaryKey(),
  nome: varchar("nome", { length: 256 }).notNull().unique(),
  comissaoPct: decimal("comissao_pct", { precision: 7, scale: 4 }).notNull().default("0"),
  ativo: boolean("ativo").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
export type VendedorComercial = typeof vendedoresComerciais.$inferSelect;
export type InsertVendedorComercial = typeof vendedoresComerciais.$inferInsert;

export const propostas = pgTable("propostas", {
  id: serial("id").primaryKey(),
  tituloProposta: varchar("titulo_proposta", { length: 256 }).notNull().default(""),
  imagemReferenciaUrl: text("imagem_referencia_url"),
  imagemRedesenhadaUrl: text("imagem_redesenhada_url"),
  // Token de acesso público — posse do link é a autorização (mesmo modelo
  // do site espelho do Guia de Fornecedores, sem senha), gerado com
  // crypto.randomBytes, nunca reaproveitado.
  token: varchar("token", { length: 64 }).notNull().unique(),
  clienteNome: varchar("clienteNome", { length: 256 }).notNull(),
  clienteCnpj: varchar("clienteCnpj", { length: 20 }),
  clienteContato: varchar("clienteContato", { length: 256 }),
  vendedorNome: varchar("vendedorNome", { length: 256 }).notNull(),
  vendedorComercialId: integer("vendedor_comercial_id").references(() => vendedoresComerciais.id, { onDelete: "set null" }),
  // JSON (string[]) das formas de pagamento habilitadas nesta proposta —
  // mesmo padrão de `priceTableSections.contentJson`: texto, não jsonb.
  formasPagamentoJson: text("formasPagamentoJson").notNull().default("[]"),
  condicaoPagamentoObs: text("condicaoPagamentoObs"),
  observacoes: text("observacoes"),
  status: propostaStatusEnum("status").notNull().default("aberta"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type Proposta = typeof propostas.$inferSelect;
export type InsertProposta = typeof propostas.$inferInsert;

// Item de uma proposta — vincula a um produto do catálogo. `precoUnitario` é
// um snapshot (não recalcula se o produto mudar depois); `ativo` é o
// habilitador que o cliente liga/desliga na página pública pra simular o
// impacto no valor total — decisão do usuário 28/09/2026: a escolha do
// cliente fica salva, não é só um estado visual descartável.
export const propostaItens = pgTable("proposta_itens", {
  id: serial("id").primaryKey(),
  propostaId: integer("propostaId").notNull().references(() => propostas.id, { onDelete: "cascade" }),
  produtoId: integer("produtoId").notNull().references(() => produtos.id),
  produtoNome: varchar("produtoNome", { length: 256 }).notNull(),
  // Texto livre do vendedor sobre este item, exibido na cotação pública e no PDF.
  descricao: text("descricao").notNull().default(""),
  // Snapshot da nesting, variações selecionadas e consumo de cada matéria-prima.
  configuracaoJson: jsonb("configuracaoJson").$type<Record<string, unknown>>().notNull().default({}),
  // Decupagem privada, calculada no servidor e preservada como snapshot.
  // Não incluir em consultas públicas nem no PDF da proposta.
  decupagemJson: jsonb("decupagem_json").$type<Record<string, unknown>>(),
  custoMaoObraUnitario: decimal("custo_mao_obra_unitario", { precision: 12, scale: 2 }),
  // Componentes seguem separados para custo/cálculo, mas podem ser exibidos
  // como um único conjunto na proposta pública.
  grupoId: varchar("grupoId", { length: 36 }),
  grupoDescricao: text("grupoDescricao").notNull().default(""),
  quantidade: decimal("quantidade", { precision: 12, scale: 4 }).notNull().default("1"),
  precoUnitario: decimal("precoUnitario", { precision: 12, scale: 2 }).notNull().default("0"),
  ativo: boolean("ativo").notNull().default(true),
  ordem: integer("ordem").notNull().default(0),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  propostaIdx: index("proposta_itens_propostaId_idx").on(table.propostaId),
  propostaGrupoIdx: index("proposta_itens_propostaId_grupoId_idx").on(table.propostaId, table.grupoId),
}));
export type PropostaItem = typeof propostaItens.$inferSelect;
export type InsertPropostaItem = typeof propostaItens.$inferInsert;

// Snapshots comerciais append-only do CPQ.
export const estudioCotacaoSnapshots = pgTable("estudio_cotacao_snapshots", {
  id: serial("id").primaryKey(),
  propostaId: integer("proposta_id").notNull().references(() => propostas.id),
  revisao: integer("revisao").notNull(),
  sourceId: varchar("source_id", { length: 80 }).notNull(),
  snapshotJson: text("snapshot_json").notNull(),
  snapshotHash: varchar("snapshot_hash", { length: 64 }).notNull(),
  tabelaPreco: varchar("tabela_preco", { length: 32 }),
  tabelaPrecoVersao: varchar("tabela_preco_versao", { length: 16 }),
  secaoId: integer("secao_id"),
  secaoTitulo: varchar("secao_titulo", { length: 256 }),
  linhaId: integer("linha_id"),
  linhaLabel: varchar("linha_label", { length: 256 }),
  faixaId: integer("faixa_id"),
  faixaIndex: integer("faixa_index"),
  faixaLabel: varchar("faixa_label", { length: 256 }),
  custoInsumos: decimal("custo_insumos", { precision: 14, scale: 2 }).notNull(),
  custoBaseFaixa: decimal("custo_base_faixa", { precision: 14, scale: 2 }).notNull(),
  margemPct: decimal("margem_pct", { precision: 7, scale: 4 }),
  precoFinal: decimal("preco_final", { precision: 14, scale: 2 }).notNull(),
  mubisysOsId: integer("mubisys_os_id"),
  criadoPor: varchar("criado_por", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, table => ({
  propostaRevisaoUidx: uniqueIndex("estudio_cotacao_snapshots_proposta_revisao_uidx").on(table.propostaId, table.revisao),
  propostaHashUidx: uniqueIndex("estudio_cotacao_snapshots_proposta_hash_uidx").on(table.propostaId, table.snapshotHash),
  osIdx: index("estudio_cotacao_snapshots_os_idx").on(table.mubisysOsId),
}));
export type EstudioCotacaoSnapshot = typeof estudioCotacaoSnapshots.$inferSelect;
export type InsertEstudioCotacaoSnapshot = typeof estudioCotacaoSnapshots.$inferInsert;

// Configuração global (linha única, id=1) usada por toda Proposta: PDF de
// condições comerciais (aparece no rodapé da página pública) e tabela de
// juros de parcelamento no cartão de crédito.
export const configuracoesComerciais = pgTable("configuracoes_comerciais", {
  id: serial("id").primaryKey(),
  condicoesComerciaisUrl: text("condicoesComerciaisUrl"),
  condicoesComerciaisNome: text("condicoesComerciaisNome"),
  // JSON de { parcelas: number, jurosPct: number }[], ordenado por parcelas.
  jurosParcelamentoJson: text("jurosParcelamentoJson").notNull().default("[]"),
  // Taxa incidente sobre o preço bruto; regras por categoria substituem o padrão.
  impostoPct: decimal("imposto_pct", { precision: 7, scale: 4 }).notNull().default("0"),
  custoFixoPct: decimal("custo_fixo_pct", { precision: 7, scale: 4 }).notNull().default("0"),
  impostosPorCategoriaJson: text("impostos_por_categoria_json").notNull().default("[]"),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type ConfiguracaoComercial = typeof configuracoesComerciais.$inferSelect;

// Configurações compartilhadas do CPQ Letreiros Express. A página HTML usa
// rotas do próprio Radrasys; o armazenamento embutido de artifacts não existe
// no deploy da Vercel.
export const estudioConfiguracoes = pgTable("estudio_configuracoes", {
  id: integer("id").primaryKey().default(1),
  configuracaoJson: jsonb("configuracaoJson").$type<Record<string, unknown>>().notNull().default({}),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type EstudioConfiguracao = typeof estudioConfiguracoes.$inferSelect;

// Cadastro compartilhado de clientes do CPQ, independente dos snapshots
// imutáveis de cada cotação.
export const estudioClientes = pgTable("estudio_clientes", {
  id: serial("id").primaryKey(),
  documento: varchar("documento", { length: 14 }).notNull(),
  razao: varchar("razao", { length: 256 }),
  fantasia: varchar("fantasia", { length: 256 }),
  endereco: varchar("endereco", { length: 1000 }),
  email: varchar("email", { length: 320 }),
  whatsapp: varchar("whatsapp", { length: 40 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
}, (table) => ({
  documentoIdx: uniqueIndex("estudio_clientes_documento_idx").on(table.documento),
  nomeIdx: index("estudio_clientes_razao_idx").on(table.razao),
  updatedIdx: index("estudio_clientes_updated_at_idx").on(table.updatedAt),
}));
export type EstudioCliente = typeof estudioClientes.$inferSelect;
export type InsertEstudioCliente = typeof estudioClientes.$inferInsert;

// Espelho local, somente leitura, do catálogo MubiSys usado pelo CPQ.
// SKU recebe um identificador estável MUBISYS-* quando a API não fornece código.
export const materiasPrimas = pgTable("materias_primas", {
  id: serial("id").primaryKey(),
  skuErp: varchar("sku_erp", { length: 120 }).notNull().unique(),
  mubisysMateriaPrimaId: integer("mubisys_materia_prima_id").notNull().unique(),
  nome: varchar("nome", { length: 256 }).notNull(),
  unidadeMedida: varchar("unidade_medida", { length: 80 }).notNull().default(""),
  custoUnitario: decimal("custo_unitario", { precision: 14, scale: 4 }),
  vendaDireta: boolean("venda_direta"),
  precoVendaDireta: decimal("preco_venda_direta", { precision: 14, scale: 4 }),
  larguraUtilMm: decimal("largura_util_mm", { precision: 12, scale: 3 }),
  alturaUtilMm: decimal("altura_util_mm", { precision: 12, scale: 3 }),
  espessuraMm: decimal("espessura_mm", { precision: 10, scale: 3 }),
  densidadeKgM3: decimal("densidade_kg_m3", { precision: 12, scale: 4 }),
  categoriaErp: varchar("categoria_erp", { length: 128 }).notNull().default(""),
  tipoErp: varchar("tipo_erp", { length: 128 }).notNull().default(""),
  statusErp: varchar("status_erp", { length: 64 }).notNull().default(""),
  ativa: boolean("ativa").notNull().default(true),
  referenciaCusto: varchar("referencia_custo", { length: 80 }),
  sincronizadoEm: timestamp("sincronizado_em").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, table => ({
  nomeIdx: index("materias_primas_nome_idx").on(table.nome),
  ativaIdx: index("materias_primas_ativa_idx").on(table.ativa),
}));
export type MateriaPrimaEspelho = typeof materiasPrimas.$inferSelect;
export type InsertMateriaPrimaEspelho = typeof materiasPrimas.$inferInsert;

// O MubiSys expõe modelos e variações na API de catálogo, mas não uma SKU
// universal documentada. `skuErp` é o código de origem quando existe ou a chave
// estável MUBISYS-MOD-/MUBISYS-VAR- derivada dos IDs externos.
export const mubisysVariacoes = pgTable("mubisys_variacoes", {
  id: serial("id").primaryKey(),
  skuErp: varchar("sku_erp", { length: 120 }).notNull().unique(),
  tipo: varchar("tipo", { length: 16 }).notNull(),
  skuProdutoErp: varchar("sku_produto_erp", { length: 120 }).notNull(),
  skuModeloErp: varchar("sku_modelo_erp", { length: 120 }).notNull(),
  mubisysProdutoId: integer("mubisys_produto_id").notNull(),
  mubisysModeloId: integer("mubisys_modelo_id").notNull(),
  mubisysVariacaoId: integer("mubisys_variacao_id"),
  produtoNome: varchar("produto_nome", { length: 256 }).notNull(),
  categoriaProduto: varchar("categoria_produto", { length: 128 }).notNull().default(""),
  produtoStatus: varchar("produto_status", { length: 64 }).notNull().default(""),
  modeloNome: varchar("modelo_nome", { length: 256 }).notNull(),
  unidadeCobranca: varchar("unidade_cobranca", { length: 80 }).notNull().default(""),
  modeloStatus: varchar("modelo_status", { length: 64 }).notNull().default(""),
  modeloValorFinal: decimal("modelo_valor_final", { precision: 14, scale: 4 }),
  variacaoNome: varchar("variacao_nome", { length: 256 }),
  variacaoDescricao: text("variacao_descricao"),
  variacaoStatus: varchar("variacao_status", { length: 64 }),
  variacaoValorFinal: decimal("variacao_valor_final", { precision: 14, scale: 4 }),
  variacaoPadrao: boolean("variacao_padrao").notNull().default(false),
  ativa: boolean("ativa").notNull().default(true),
  sincronizadoEm: timestamp("sincronizado_em").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, table => ({
  produtoModeloIdx: index("mubisys_variacoes_produto_modelo_idx").on(table.mubisysProdutoId, table.mubisysModeloId),
  variacaoIdx: index("mubisys_variacoes_variacao_idx").on(table.mubisysVariacaoId),
  skuModeloIdx: index("mubisys_variacoes_sku_modelo_idx").on(table.skuModeloErp),
}));
export type MubiSysVariacaoEspelho = typeof mubisysVariacoes.$inferSelect;
export type InsertMubiSysVariacaoEspelho = typeof mubisysVariacoes.$inferInsert;

// Cada linha guarda o consumo original e a fórmula equivalente do CPQ.
// Linhas comuns apontam para a entidade tipo=modelo; linhas específicas apontam
// para tipo=variacao. Ao cotar uma variação, o servidor/client combina ambas.
export const composicoesVariacoes = pgTable("composicoes_variacoes", {
  id: serial("id").primaryKey(),
  variacaoSkuErp: varchar("variacao_sku_erp", { length: 120 }).notNull()
    .references(() => mubisysVariacoes.skuErp, { onDelete: "restrict", onUpdate: "cascade" }),
  materiaPrimaSkuErp: varchar("materia_prima_sku_erp", { length: 120 }).notNull()
    .references(() => materiasPrimas.skuErp, { onDelete: "restrict", onUpdate: "cascade" }),
  mubisysModeloId: integer("mubisys_modelo_id").notNull(),
  mubisysVariacaoId: integer("mubisys_variacao_id"),
  consumoQuantidade: decimal("consumo_quantidade", { precision: 14, scale: 6 }).notNull(),
  unidadeConsumo: varchar("unidade_consumo", { length: 80 }).notNull(),
  larguraMm: decimal("largura_mm", { precision: 12, scale: 3 }),
  alturaMm: decimal("altura_mm", { precision: 12, scale: 3 }),
  espessuraMm: decimal("espessura_mm", { precision: 10, scale: 3 }),
  descritivoComposicao: text("descritivo_composicao"),
  perfilConsumoMubiSys: varchar("perfil_consumo_mubisys", { length: 160 }).notNull(),
  formulaConsumo: varchar("formula_consumo", { length: 24 }).notNull(),
  ordem: integer("ordem").notNull().default(0),
  origem: varchar("origem", { length: 24 }).notNull().default("csv"),
  importadoEm: timestamp("importado_em").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, table => ({
  varianteIdx: index("composicoes_variacoes_variacao_idx").on(table.variacaoSkuErp),
  materiaPrimaIdx: index("composicoes_variacoes_materia_prima_idx").on(table.materiaPrimaSkuErp),
  modeloIdx: index("composicoes_variacoes_modelo_idx").on(table.mubisysModeloId),
  unicaLinhaIdx: uniqueIndex("composicoes_variacoes_linha_idx").on(table.variacaoSkuErp, table.materiaPrimaSkuErp, table.ordem),
}));
export type ComposicaoVariacaoEspelho = typeof composicoesVariacoes.$inferSelect;
export type InsertComposicaoVariacaoEspelho = typeof composicoesVariacoes.$inferInsert;

// Acabamentos e equipamentos importados de arquivo de engenharia. A API
// pública não oferece esses vínculos com a composição.
export const acabamentos = pgTable("acabamentos", {
  id: serial("id").primaryKey(),
  mubisysAcabamentoId: integer("mubisys_acabamento_id").notNull().unique(),
  nome: varchar("nome", { length: 256 }).notNull(),
  tipo: varchar("tipo", { length: 120 }).notNull().default(""),
  unidade: varchar("unidade", { length: 40 }).notNull().default(""),
  custoMateriaPrima: decimal("custo_materia_prima", { precision: 14, scale: 4 }),
  custoMaoDeObra: decimal("custo_mao_de_obra", { precision: 14, scale: 4 }),
  custoAdicional: decimal("custo_adicional", { precision: 14, scale: 4 }),
  produtividadeHora: decimal("produtividade_hora", { precision: 14, scale: 6 }),
  tipoCalculo: varchar("tipo_calculo", { length: 24 }),
  ativo: boolean("ativo").notNull().default(true),
  atualizadoEm: timestamp("atualizado_em").defaultNow().notNull(),
}, table => ({ nomeIdx: index("acabamentos_nome_idx").on(table.nome) }));
export type AcabamentoMubiSys = typeof acabamentos.$inferSelect;
export type InsertAcabamentoMubiSys = typeof acabamentos.$inferInsert;

export const composicaoItemAcabamentos = pgTable("composicao_item_acabamentos", {
  id: serial("id").primaryKey(),
  composicaoItemId: integer("composicao_item_id").notNull()
    .references(() => composicoesVariacoes.id, { onDelete: "cascade" }),
  acabamentoId: integer("acabamento_id").notNull()
    .references(() => acabamentos.id, { onDelete: "restrict" }),
  quantidade: decimal("quantidade", { precision: 14, scale: 6 }).notNull().default("1"),
  unidade: varchar("unidade", { length: 80 }).notNull().default(""),
  formulaConsumo: varchar("formula_consumo", { length: 24 }),
  ordem: integer("ordem").notNull().default(0),
  horasEquipamento: decimal("horas_equipamento", { precision: 12, scale: 4 }),
}, table => ({
  itemIdx: index("composicao_item_acabamentos_item_idx").on(table.composicaoItemId, table.ordem),
  unicoIdx: uniqueIndex("composicao_item_acabamentos_unico_idx").on(table.composicaoItemId, table.acabamentoId, table.ordem),
}));

export const equipamentos = pgTable("equipamentos", {
  id: serial("id").primaryKey(),
  mubisysEquipamentoId: integer("mubisys_equipamento_id").notNull().unique(),
  nome: varchar("nome", { length: 256 }).notNull(),
  tipo: varchar("tipo", { length: 120 }).notNull().default(""),
  custoHora: decimal("custo_hora", { precision: 14, scale: 4 }),
  ativo: boolean("ativo").notNull().default(true),
  atualizadoEm: timestamp("atualizado_em").defaultNow().notNull(),
}, table => ({ nomeIdx: index("equipamentos_nome_idx").on(table.nome) }));
export type EquipamentoMubiSys = typeof equipamentos.$inferSelect;
export type InsertEquipamentoMubiSys = typeof equipamentos.$inferInsert;

export const composicaoItemEquipamentos = pgTable("composicao_item_equipamentos", {
  id: serial("id").primaryKey(),
  composicaoItemId: integer("composicao_item_id").notNull()
    .references(() => composicoesVariacoes.id, { onDelete: "cascade" }),
  equipamentoId: integer("equipamento_id").notNull()
    .references(() => equipamentos.id, { onDelete: "restrict" }),
  horas: decimal("horas", { precision: 12, scale: 4 }).notNull().default("0"),
  quantidade: decimal("quantidade", { precision: 14, scale: 6 }).notNull().default("1"),
  ordem: integer("ordem").notNull().default(0),
}, table => ({
  itemIdx: index("composicao_item_equipamentos_item_idx").on(table.composicaoItemId, table.ordem),
  unicoIdx: uniqueIndex("composicao_item_equipamentos_unico_idx").on(table.composicaoItemId, table.equipamentoId, table.ordem),
}));

export const mubisysEspelhoSyncStatus = pgTable("mubisys_espelho_sync_status", {
  chave: varchar("chave", { length: 64 }).primaryKey(),
  status: varchar("status", { length: 16 }).notNull().default("nunca"),
  ultimaTentativaEm: timestamp("ultima_tentativa_em"),
  ultimaSincronizacaoEm: timestamp("ultima_sincronizacao_em"),
  ultimaImportacaoComposicaoEm: timestamp("ultima_importacao_composicao_em"),
  produtosSincronizados: integer("produtos_sincronizados").notNull().default(0),
  variacoesSincronizadas: integer("variacoes_sincronizadas").notNull().default(0),
  materiasPrimasSincronizadas: integer("materias_primas_sincronizadas").notNull().default(0),
  linhasComposicao: integer("linhas_composicao").notNull().default(0),
  ultimoArquivo: varchar("ultimo_arquivo", { length: 255 }),
  ultimoErro: text("ultimo_erro"),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
export type MubiSysEspelhoSyncStatus = typeof mubisysEspelhoSyncStatus.$inferSelect;

// Configuração de composição comercial de cada modelo do catálogo MubiSys.
// A API do ERP não fornece a ficha técnica; este cadastro é compartilhado entre
// vendedores no banco do Radrasys.
export const estudioKits = pgTable("estudio_kits", {
  chave: varchar("chave", { length: 80 }).primaryKey(),
  produtoId: integer("produto_id").notNull(),
  modeloId: integer("modelo_id").notNull(),
  dadosJson: jsonb("dados_json").$type<Record<string, unknown>>().notNull().default({}),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => ({
  produtoModeloIdx: uniqueIndex("estudio_kits_produto_modelo_idx").on(table.produtoId, table.modeloId),
}));
export type EstudioKit = typeof estudioKits.$inferSelect;
export type InsertEstudioKit = typeof estudioKits.$inferInsert;

// Formatos de chapa por matéria-prima do catálogo MubiSys. O ERP fornece custo
// e identificação do material, mas não expõe dimensões de chapa; os formatos
// usados pelo nesting ficam cadastrados localmente e podem ter vários tamanhos.
export const estudioChapas = pgTable("estudio_chapas", {
  id: serial("id").primaryKey(),
  mubisysMateriaPrimaId: integer("mubisys_materia_prima_id").notNull(),
  nome: varchar("nome", { length: 256 }).notNull(),
  larguraMm: integer("largura_mm").notNull(),
  alturaMm: integer("altura_mm").notNull(),
  // Uma ou mais referências Pantone da mesma chapa, separadas por vírgula (ex.: "021 C, 804 C").
  pantoneCode: varchar("pantone_code", { length: 200 }),
  cmykC: decimal("cmyk_c", { precision: 5, scale: 2 }),
  cmykM: decimal("cmyk_m", { precision: 5, scale: 2 }),
  cmykY: decimal("cmyk_y", { precision: 5, scale: 2 }),
  cmykK: decimal("cmyk_k", { precision: 5, scale: 2 }),
  transmissaoLuzPct: decimal("transmissao_luz_pct", { precision: 5, scale: 2 }),
  transparenciaTipo: varchar("transparencia_tipo", { length: 20 }),
  /** Bobina: altura_mm é a largura fixa; largura_mm guarda só o comprimento máximo (teto) do rolo. */
  bobina: boolean("bobina").notNull().default(false),
  /** Falso = a matéria-prima não tem configuração de cor e fica fora da análise de cores. */
  temCor: boolean("tem_cor").notNull().default(true),
  principal: boolean("principal").notNull().default(false),
  ativo: boolean("ativo").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => ({
  materialIdx: index("estudio_chapas_material_idx").on(table.mubisysMateriaPrimaId, table.ativo),
}));
export type EstudioChapa = typeof estudioChapas.$inferSelect;
export type InsertEstudioChapa = typeof estudioChapas.$inferInsert;

// Catálogo de cores sólidas e translúcidas Imprimax. Os registros são
// importados de catálogo/planilha validada; não há API pública documentada.
export const estudioImprimaxAdesivos = pgTable("estudio_imprimax_adesivos", {
  id: serial("id").primaryKey(),
  codigo: varchar("codigo", { length: 80 }).notNull(),
  linha: varchar("linha", { length: 120 }).notNull(),
  nomeCor: varchar("nome_cor", { length: 160 }).notNull(),
  tipoVinil: varchar("tipo_vinil", { length: 24 }).notNull(),
  acabamento: varchar("acabamento", { length: 40 }),
  corHex: varchar("cor_hex", { length: 7 }),
  pantoneCode: varchar("pantone_code", { length: 32 }),
  cmykC: decimal("cmyk_c", { precision: 5, scale: 2 }),
  cmykM: decimal("cmyk_m", { precision: 5, scale: 2 }),
  cmykY: decimal("cmyk_y", { precision: 5, scale: 2 }),
  cmykK: decimal("cmyk_k", { precision: 5, scale: 2 }),
  transmissaoLuzPct: decimal("transmissao_luz_pct", { precision: 5, scale: 2 }),
  precoM2: decimal("preco_m2", { precision: 12, scale: 4 }),
  catalogoVersao: varchar("catalogo_versao", { length: 60 }),
  origemUrl: text("origem_url"),
  ativo: boolean("ativo").notNull().default(true),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, table => ({
  codigoUidx: uniqueIndex("estudio_imprimax_codigo_uidx").on(table.codigo),
  ativoIdx: index("estudio_imprimax_ativo_idx").on(table.ativo, table.linha),
}));
export type EstudioImprimaxAdesivo = typeof estudioImprimaxAdesivos.$inferSelect;
export type InsertEstudioImprimaxAdesivo = typeof estudioImprimaxAdesivos.$inferInsert;

// Custos unitários de impressão. Valores nulos são pendências comerciais,
// nunca custo zero presumido.
export const estudioPrecosImpressao = pgTable("estudio_precos_impressao", {
  id: integer("id").primaryKey().default(1),
  vinilBrancoM2: decimal("vinil_branco_m2", { precision: 12, scale: 4 }),
  vinilBrancoTransmissaoPct: decimal("vinil_branco_transmissao_pct", { precision: 5, scale: 2 }),
  vinilTransparenteM2: decimal("vinil_transparente_m2", { precision: 12, scale: 4 }),
  vinilTransparenteTransmissaoPct: decimal("vinil_transparente_transmissao_pct", { precision: 5, scale: 2 }),
  impressaoM2: decimal("impressao_m2", { precision: 12, scale: 4 }),
  laminacaoM2: decimal("laminacao_m2", { precision: 12, scale: 4 }),
  larguraBobinaMm: integer("largura_bobina_mm"),
  larguraUtilBobinaMm: integer("largura_util_bobina_mm"),
  sangriaPerimetralMm: decimal("sangria_perimetral_mm", { precision: 6, scale: 2 }).notNull().default("3.00"),
  retalhoReutilizavel: boolean("retalho_reutilizavel").notNull().default(false),
  laminacaoPadrao: boolean("laminacao_padrao").notNull().default(false),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
export type EstudioPrecoImpressao = typeof estudioPrecosImpressao.$inferSelect;

// Snapshot por região de cor para auditoria e recálculo da proposta.
export const estudioMapeamentoCoresCotacao = pgTable("estudio_mapeamento_cores_cotacao", {
  id: serial("id").primaryKey(),
  sourceId: varchar("source_id", { length: 80 }).notNull(),
  regionKey: varchar("region_key", { length: 80 }).notNull(),
  corHex: varchar("cor_hex", { length: 7 }),
  corRgbJson: jsonb("cor_rgb_json").$type<{ r: number; g: number; b: number } | null>(),
  pantoneCode: varchar("pantone_code", { length: 32 }),
  cmykC: decimal("cmyk_c", { precision: 5, scale: 2 }),
  cmykM: decimal("cmyk_m", { precision: 5, scale: 2 }),
  cmykY: decimal("cmyk_y", { precision: 5, scale: 2 }),
  cmykK: decimal("cmyk_k", { precision: 5, scale: 2 }),
  tipoCor: varchar("tipo_cor", { length: 24 }).notNull(),
  areaM2: decimal("area_m2", { precision: 12, scale: 6 }),
  modoIluminacao: varchar("modo_iluminacao", { length: 24 }).notNull().default("sem_iluminacao"),
  tipoSugestao: varchar("tipo_sugestao", { length: 24 }).notNull(),
  chapaId: integer("chapa_id"),
  imprimaxAdesivoId: integer("imprimax_adesivo_id"),
  deltaE00: decimal("delta_e00", { precision: 8, scale: 3 }),
  custoEstimado: decimal("custo_estimado", { precision: 12, scale: 4 }),
  detalhesJson: jsonb("detalhes_json").$type<Record<string, unknown>>().notNull().default({}),
  aprovado: boolean("aprovado").notNull().default(false),
  aprovadoPor: varchar("aprovado_por", { length: 80 }),
  aprovadoEm: timestamp("aprovado_em"),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, table => ({
  sourceRegionUidx: uniqueIndex("estudio_cores_cotacao_source_region_uidx").on(table.sourceId, table.regionKey),
  sourceIdx: index("estudio_cores_cotacao_source_idx").on(table.sourceId),
}));
export type EstudioMapeamentoCorCotacao = typeof estudioMapeamentoCoresCotacao.$inferSelect;

// ─── 3D do CPQ: materiais visuais (PBR) ─────────────────────────────────────
// Perfil visual de um material para a renderização 3D (ver server/services/cpqRender3d.ts). Cada linha é UMA VERSÃO do perfil:
// um perfil usado numa aprovação 3D é imutável (a edição relevante cria nova versão com o mesmo slug) e a cotação emitida guarda
// profile_id + versão. `ativo` marca a versão corrente do slug (a que novos vínculos usam).
export const cpqRenderMaterialProfiles = pgTable("cpq_render_material_profiles", {
  id: serial("id").primaryKey(),
  slug: varchar("slug", { length: 80 }).notNull(),
  versao: integer("versao").notNull().default(1),
  nome: varchar("nome", { length: 160 }).notNull(),
  familia: varchar("familia", { length: 32 }).notNull(),
  ativo: boolean("ativo").notNull().default(true),
  // Acabamento descritivo (ex.: "escovado 180 grit", "PU fosco"); o veio vai em pbr_json.anisotropyRotationRad.
  acabamento: varchar("acabamento", { length: 160 }),
  // Marcado por um gestor depois de comparar o shader com a amostra física. Falso = aparência ainda aproximada.
  calibrado: boolean("calibrado").notNull().default(false),
  pbrJson: jsonb("pbr_json").$type<Record<string, unknown>>().notNull(),
  notas: text("notas"),
  autorNome: varchar("autor_nome", { length: 160 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, table => ({
  slugVersaoUidx: uniqueIndex("cpq_render_profiles_slug_versao_uidx").on(table.slug, table.versao),
  ativoIdx: index("cpq_render_profiles_ativo_idx").on(table.ativo, table.familia),
}));
export type CpqRenderMaterialProfile = typeof cpqRenderMaterialProfiles.$inferSelect;
export type InsertCpqRenderMaterialProfile = typeof cpqRenderMaterialProfiles.$inferInsert;

// Mapas de textura de um perfil. Foto de referência (kind = "reference") é só para comparação humana; baseColor sem luz gravada;
// normal/roughness/metalness/anisotropy/ao são mapas de dados. O arquivo vive no UploadThing (nunca base64 no banco).
export const cpqRenderMaterialAssets = pgTable("cpq_render_material_assets", {
  id: serial("id").primaryKey(),
  profileId: integer("profile_id").notNull().references(() => cpqRenderMaterialProfiles.id, { onDelete: "cascade" }),
  kind: varchar("kind", { length: 16 }).notNull(),
  url: text("url").notNull(),
  storageKey: varchar("storage_key", { length: 256 }),
  mimeType: varchar("mime_type", { length: 32 }).notNull(),
  sha256: varchar("sha256", { length: 64 }).notNull(),
  widthPx: integer("width_px"),
  heightPx: integer("height_px"),
  // Quantos milímetros reais o tile (a imagem inteira) representa — base do repeat calculado pela dimensão física da peça.
  tileWidthMm: decimal("tile_width_mm", { precision: 10, scale: 3 }),
  tileHeightMm: decimal("tile_height_mm", { precision: 10, scale: 3 }),
  colorSpace: varchar("color_space", { length: 8 }).notNull().default("none"),
  sourceNote: text("source_note"),
  calibrated: boolean("calibrated").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, table => ({
  profileIdx: index("cpq_render_assets_profile_idx").on(table.profileId, table.kind),
}));
export type CpqRenderMaterialAsset = typeof cpqRenderMaterialAssets.$inferSelect;
export type InsertCpqRenderMaterialAsset = typeof cpqRenderMaterialAssets.$inferInsert;

// Vínculo matéria-prima do MubiSys → versão do perfil visual, com overrides limitados (cor, direção do veio).
export const cpqRenderMaterialLinks = pgTable("cpq_render_material_links", {
  mubisysMateriaPrimaId: integer("mubisys_materia_prima_id").primaryKey(),
  profileId: integer("profile_id").notNull().references(() => cpqRenderMaterialProfiles.id, { onDelete: "restrict" }),
  overridesJson: jsonb("overrides_json").$type<Record<string, unknown>>(),
  atualizadoPor: varchar("atualizado_por", { length: 160 }),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, table => ({
  profileIdx: index("cpq_render_links_profile_idx").on(table.profileId),
}));
export type CpqRenderMaterialLink = typeof cpqRenderMaterialLinks.$inferSelect;

// Auditoria das aprovações humanas do 3D, por orçamento (source_id) e hash da especificação. `profile_ids` trava os perfis usados
// (um perfil citado aqui deixa de ser editável: edição cria nova versão).
export const cpqRender3dApprovals = pgTable("cpq_render3d_approvals", {
  id: serial("id").primaryKey(),
  sourceId: varchar("source_id", { length: 80 }).notNull(),
  specHash: varchar("spec_hash", { length: 64 }).notNull(),
  vectorHash: varchar("vector_hash", { length: 64 }).notNull(),
  approvedById: varchar("approved_by_id", { length: 80 }).notNull(),
  approvedByName: varchar("approved_by_name", { length: 160 }).notNull(),
  approvedByRole: varchar("approved_by_role", { length: 32 }).notNull(),
  previewDayUrl: text("preview_day_url"),
  previewNightUrl: text("preview_night_url"),
  previewExplodedUrl: text("preview_exploded_url"),
  profileIds: integer("profile_ids").array().notNull().default([]),
  materiaisJson: jsonb("materiais_json").$type<unknown[]>().notNull().default([]),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, table => ({
  sourceIdx: index("cpq_render3d_approvals_source_idx").on(table.sourceId, table.createdAt),
  specIdx: index("cpq_render3d_approvals_spec_idx").on(table.specHash),
}));
export type CpqRender3dApprovalRow = typeof cpqRender3dApprovals.$inferSelect;

// ─── SISTEMA DE USUÁRIOS LOCAIS E PERMISSÕES ────────────────────────────────

// Tipos de role do sistema
export const APP_ROLES = ["master", "admin", "gestor", "vendas", "logistica", "producao", "financeiro", "empacotamento"] as const;
export type AppRole = typeof APP_ROLES[number];
export const appRoleEnum = pgEnum("app_role", APP_ROLES);

// Chaves de todas as páginas/abas do sistema
export const PAGE_KEYS = [
  "painel", "retrabalhos", "inserir", "biblioteca", "reincidencia",
  "relatorio", "insights", "conhecimento", "fornecedores", "rotinas",
  "regulamentos", "pops", "tabela-preco",
  "logistica-dashboard", "logistica-solicitacoes", "logistica-minhas-cotacoes",
  "logistica-transportadoras", "logistica-consulta", "logistica-importar-cte",
  "logistica-assertividade", "logistica-empacotamento",
  "operacoes-performance", "operacoes-custo-solda", "operacoes-custo-led",
  "biblioteca-arquivos", "sugestoes-conhecimento",
  "auditoria",
  "cargos-funcoes",
  "financeiro",
  "admin", "admin-usuarios", "admin-permissoes",
  "comercial-performance", "comercial-metas", "comercial-crm", "comercial-crm-config",
  "comercial-tabela-preco", "comercial-planos-acao", "comercial-geografia", "comercial-insights-ia",
  "comercial-cotacoes-externas",
  "qualidade-planos", "qualidade-desempenho",
  "logistica-cte", "logistica-insights-ia",
  "metricas",
  "treinamento",
  "pcp",
] as const;
export type PageKey = typeof PAGE_KEYS[number];

// ─── BETTER AUTH (Fase 3 da migração) ───────────────────────────────────────
// Nomes de tabela/export em singular (user/session/account/verification) não
// seguem a convenção plural do resto deste arquivo — é o nome de modelo
// padrão que o drizzleAdapter do Better Auth espera encontrar como chave do
// módulo de schema. Substituem as antigas `local_users`/`users` (OAuth),
// removidas nesta mesma tarefa (Fase 3, Tarefa 3.2) junto com o código que
// as consumia.
export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("emailVerified").default(false).notNull(),
  image: text("image"),
  role: appRoleEnum("role").notNull().default("vendas"),
  banned: boolean("banned"),
  banReason: text("banReason"),
  banExpires: timestamp("banExpires"),
  username: text("username").unique(),
  displayUsername: text("displayUsername"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type BetterAuthUser = typeof user.$inferSelect;
export type InsertBetterAuthUser = typeof user.$inferInsert;

// Trilha append-only das exceções de margem aplicadas a itens de propostas.
// A auditoria conserva o itemId mesmo se a linha comercial for removida.
export const propostasExcecoesMargem = pgTable("propostas_excecoes_margem", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  propostaId: integer("proposta_id").notNull().references(() => propostas.id),
  itemId: integer("item_id").notNull(),
  gestorId: text("gestor_id").notNull().references(() => user.id),
  gestorNome: varchar("gestor_nome", { length: 128 }).notNull(),
  gestorRole: varchar("gestor_role", { length: 32 }).notNull(),
  produtoId: integer("produto_id").notNull(),
  precoAprovado: decimal("preco_aprovado", { precision: 12, scale: 2 }).notNull(),
  precoMinimoTecnico: decimal("preco_minimo_tecnico", { precision: 12, scale: 2 }).notNull(),
  motivoJustificativa: text("motivo_justificativa").notNull(),
  reciboAssinado: text("recibo_assinado").notNull(),
  dadosJson: jsonb("dados_json").$type<Record<string, unknown>>().notNull(),
  criadoEm: timestamp("criado_em").defaultNow().notNull(),
}, table => ({
  propostaIdx: index("propostas_excecoes_margem_proposta_idx").on(table.propostaId, table.criadoEm),
  itemIdx: index("propostas_excecoes_margem_item_idx").on(table.itemId, table.criadoEm),
  gestorIdx: index("propostas_excecoes_margem_gestor_idx").on(table.gestorId),
}));
export type PropostaExcecaoMargem = typeof propostasExcecoesMargem.$inferSelect;

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expiresAt").notNull(),
  token: text("token").notNull().unique(),
  ipAddress: text("ipAddress"),
  userAgent: text("userAgent"),
  userId: text("userId").notNull().references(() => user.id, { onDelete: "cascade" }),
  impersonatedBy: text("impersonatedBy"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("accountId").notNull(),
  providerId: text("providerId").notNull(),
  userId: text("userId").notNull().references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("accessToken"),
  refreshToken: text("refreshToken"),
  idToken: text("idToken"),
  accessTokenExpiresAt: timestamp("accessTokenExpiresAt"),
  refreshTokenExpiresAt: timestamp("refreshTokenExpiresAt"),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expiresAt").notNull(),
  createdAt: timestamp("createdAt").defaultNow(),
  updatedAt: timestamp("updatedAt").defaultNow(),
});

// Permissões de acesso por role × página
export const rolePermissions = pgTable("role_permissions", {
  id: serial("id").primaryKey(),
  role: appRoleEnum("role").notNull(),
  pageKey: varchar("pageKey", { length: 64 }).notNull(),
  canAccess: simNaoEnum("canAccess").default("nao").notNull(),
});
export type RolePermission = typeof rolePermissions.$inferSelect;
export type InsertRolePermission = typeof rolePermissions.$inferInsert;

// ─── MÓDULO LOGÍSTICA ──────────────────────────────────────────────────────

// Transportadoras parceiras
export const transportadoras = pgTable("transportadoras", {
  id: serial("id").primaryKey(),
  nome: varchar("nome", { length: 128 }).notNull(),
  site: varchar("site", { length: 256 }),
  endereco: text("endereco"),
  referencia: text("referencia"),
  nomeContato: varchar("nomeContato", { length: 128 }),
  telefoneContato: varchar("telefoneContato", { length: 32 }),
  whatsappContato: varchar("whatsappContato", { length: 32 }),
  nomeContatoNegocial: varchar("nomeContatoNegocial", { length: 128 }),
  telefoneContatoNegocial: varchar("telefoneContatoNegocial", { length: 32 }),
  emailContatoNegocial: varchar("emailContatoNegocial", { length: 128 }),
  formaCotacao: formaCotacaoEnum("formaCotacao").default("site"),
  linkSiteCotacao: varchar("linkSiteCotacao", { length: 256 }),
  modais: text("modais"), // JSON array: ["rodoviario", "aereo"]
  pesoMaxKg: decimal("pesoMaxKg", { precision: 10, scale: 2 }),
  alturaMaxCm: decimal("alturaMaxCm", { precision: 8, scale: 2 }),
  larguraMaxCm: decimal("larguraMaxCm", { precision: 8, scale: 2 }),
  comprimentoMaxCm: decimal("comprimentoMaxCm", { precision: 8, scale: 2 }),
  somaMaxCm: decimal("somaMaxCm", { precision: 8, scale: 2 }),
  horarioLimiteColeta: varchar("horarioLimiteColeta", { length: 8 }),
  horarioLimiteMercadoria: varchar("horarioLimiteMercadoria", { length: 8 }),
  distanciaSedMin: integer("distanciaSedMin"),
  observacoes: text("observacoes"),
  ativa: simNaoEnum("ativa").default("sim").notNull(),
  logoUrl: varchar("logoUrl", { length: 512 }),
  // Novos campos
  realizaColeta: simNaoEnum("realizaColeta").default("nao"),
  ultAtualizTabela: varchar("ultAtualizTabela", { length: 16 }), // YYYY-MM-DD
  semTabelaNegociavel: simNaoEnum("semTabelaNegociavel").default("nao"),
  whatsappContatoNegocial: varchar("whatsappContatoNegocial", { length: 32 }),
  portalUrl: varchar("portalUrl", { length: 256 }),
  portalUsuario: varchar("portalUsuario", { length: 128 }),
  portalEmail: varchar("portalEmail", { length: 128 }),
  portalObservacao: text("portalObservacao"),
  portalSenha: varchar("portalSenha", { length: 256 }),
  ultAtualizCidades: varchar("ultAtualizCidades", { length: 16 }), // YYYY-MM-DD
  coberturaTotal: integer("coberturaTotal").default(0), // 1 = atende todos os municípios do Brasil
  contatoRastreio: text("contatoRastreio"),
  origem: varchar("origem", { length: 40 }).default("Manual").notNull(), // 'Frenet' | 'Manual'
  bairro: varchar("bairro", { length: 160 }),
  cep: varchar("cep", { length: 20 }),
  cidade: varchar("cidade", { length: 160 }),
  uf: varchar("uf", { length: 2 }),
  cnpj: varchar("cnpj", { length: 24 }),
  googleMapsUrl: varchar("googleMapsUrl", { length: 512 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type Transportadora = typeof transportadoras.$inferSelect;
export type InsertTransportadora = typeof transportadoras.$inferInsert;

// Avaliações de serviço das transportadoras
export const transportadoraAvaliacoes = pgTable("transportadora_avaliacoes", {
  id: serial("id").primaryKey(),
  transportadoraId: integer("transportadoraId").notNull(),
  estrelas: integer("estrelas").notNull(), // 1-5
  comentario: text("comentario"),
  autor: varchar("autor", { length: 128 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type TransportadoraAvaliacao = typeof transportadoraAvaliacoes.$inferSelect;
export type InsertTransportadoraAvaliacao = typeof transportadoraAvaliacoes.$inferInsert;

// Filiais das transportadoras
export const transportadoraFiliais = pgTable("transportadora_filiais", {
  id: serial("id").primaryKey(),
  transportadoraId: integer("transportadoraId").notNull(),
  nome: varchar("nome", { length: 128 }).notNull(),
  endereco: text("endereco"),
  cidade: varchar("cidade", { length: 128 }),
  estado: varchar("estado", { length: 2 }),
  telefone: varchar("telefone", { length: 256 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type TransportadoraFilial = typeof transportadoraFiliais.$inferSelect;
export type InsertTransportadoraFilial = typeof transportadoraFiliais.$inferInsert;

// Cidades/regiões atendidas por cada transportadora
export const transportadoraCidades = pgTable("transportadora_cidades", {
  id: serial("id").primaryKey(),
  transportadoraId: integer("transportadoraId").notNull(),
  cidade: varchar("cidade", { length: 128 }).notNull(),
  estado: varchar("estado", { length: 2 }).notNull(),
  telefone: varchar("telefone", { length: 256 }), // telefone(s) do adicional nessa cidade
  observacao: varchar("observacao", { length: 512 }), // obs adicionais (ex: cidades cobertas)
  endereco: varchar("endereco", { length: 512 }), // endereço do ponto de coleta/entrega nessa cidade
  responsavel: varchar("responsavel", { length: 128 }), // nome do responsável nessa cidade
  sede: varchar("sede", { length: 128 }), // nome da sede/filial responsável por essa cidade
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type TransportadoraCidade = typeof transportadoraCidades.$inferSelect;
export type InsertTransportadoraCidade = typeof transportadoraCidades.$inferInsert;

// Solicitações de cotação de frete
export const cotacoesFrete = pgTable("cotacoes_frete", {
  id: serial("id").primaryKey(),
  osNumero: varchar("osNumero", { length: 32 }),
  solicitanteId: text("solicitanteId"), // user.id (Better Auth)
  solicitanteNome: varchar("solicitanteNome", { length: 128 }),
  destinatarioNome: varchar("destinatarioNome", { length: 256 }),
  destinatarioCnpj: varchar("destinatarioCnpj", { length: 32 }),
  cepDestino: varchar("cepDestino", { length: 10 }),
  municipio: varchar("municipio", { length: 128 }),
  estado: varchar("estado", { length: 2 }),
  modalidadeFrete: modalidadeFreteEnum("modalidadeFrete"),
  dimensoesLargura: decimal("dimensoesLargura", { precision: 8, scale: 2 }),
  dimensoesAltura: decimal("dimensoesAltura", { precision: 8, scale: 2 }),
  dimensoesComprimento: decimal("dimensoesComprimento", { precision: 8, scale: 2 }),
  pesoKg: decimal("pesoKg", { precision: 8, scale: 2 }),
  valorNf: decimal("valorNf", { precision: 12, scale: 2 }),
  observacoes: text("observacoes"),
  observacaoGol: text("observacaoGol"),
  fotoUrl: text("fotoUrl"),
  empacotamentoPedidoId: integer("empacotamentoPedidoId"),
  empacotamentoPedidoNumero: varchar("empacotamentoPedidoNumero", { length: 64 }),
  status: cotacaoStatusEnum("status").default("aberta").notNull(),
  quantidadeVolumes: integer("quantidadeVolumes").default(1),
  volumesJson: text("volumesJson"),
  fotosJson: text("fotosJson"),
  empacotadores: varchar("empacotadores", { length: 512 }),
  osAprovacao: varchar("osAprovacao", { length: 64 }), // texto livre vindo do cache MubiSys, ex: "17/07/2026 às 10:36"
  osEntrega: varchar("osEntrega", { length: 64 }),
  osVendedor: varchar("osVendedor", { length: 128 }),
  transportadoraSelecionadaId: integer("transportadoraSelecionadaId"),
  horarioDecisaoMs: varchar("horarioDecisaoMs", { length: 8 }), // ex: "14:30" — horário limite de decisão no fuso MS
  dataSource: varchar("dataSource", { length: 32 }), // 'mub' | 'brasilapi' | null
  tipoMaterial: varchar("tipoMaterial", { length: 256 }),
  dataEntregaPrevista: date("dataEntregaPrevista"),
  dataDespacho: timestamp("dataDespacho"),
  temRetrabalho: boolean("temRetrabalho").default(false),
  tipoRetrabalho: varchar("tipoRetrabalho", { length: 64 }),
  motivoRetrabalho: text("motivoRetrabalho"),
  retrabalhoVinculadoId: integer("retrabalhoVinculadoId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type CotacaoFrete = typeof cotacoesFrete.$inferSelect;
export type InsertCotacaoFrete = typeof cotacoesFrete.$inferInsert;

// Opções de cotação oferecidas pela logística
export const cotacaoOpcoes = pgTable("cotacao_opcoes", {
  id: serial("id").primaryKey(),
  cotacaoId: integer("cotacaoId").notNull(),
  transportadoraId: integer("transportadoraId"),
  transportadoraNome: varchar("transportadoraNome", { length: 128 }),
  valorFrete: decimal("valorFrete", { precision: 10, scale: 2 }).notNull(),
  prazoDias: integer("prazoDias"),
  modal: varchar("modal", { length: 32 }),
  observacoes: text("observacoes"),
  tipoPrazo: tipoPrazoEnum("tipoPrazo").default("uteis"),
  selecionada: simNaoEnum("selecionada").default("nao").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type CotacaoOpcao = typeof cotacaoOpcoes.$inferSelect;
export type InsertCotacaoOpcao = typeof cotacaoOpcoes.$inferInsert;

// Comentários internos por cotação
export const cotacaoComentarios = pgTable("cotacao_comentarios", {
  id: serial("id").primaryKey(),
  cotacaoId: integer("cotacaoId").notNull(),
  autorId: text("autorId"), // user.id (Better Auth)
  autorNome: varchar("autorNome", { length: 128 }).notNull().default("Sistema"),
  texto: text("texto"),
  audioUrl: varchar("audioUrl", { length: 512 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type CotacaoComentario = typeof cotacaoComentarios.$inferSelect;
export type InsertCotacaoComentario = typeof cotacaoComentarios.$inferInsert;

// Importações de CT-e
export const cteImportacoes = pgTable("cte_importacoes", {
  id: serial("id").primaryKey(),
  numeroCte: varchar("numeroCte", { length: 64 }).notNull(),
  transportadoraId: integer("transportadoraId"),
  transportadoraNome: varchar("transportadoraNome", { length: 128 }),
  valor: decimal("valor", { precision: 12, scale: 2 }),
  dataEmissao: timestamp("dataEmissao"),
  remetente: varchar("remetente", { length: 256 }),
  destinatario: varchar("destinatario", { length: 256 }),
  municipioDestino: varchar("municipioDestino", { length: 128 }),
  estadoDestino: varchar("estadoDestino", { length: 2 }),
  rawData: text("rawData"), // JSON com dados brutos do CT-e
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type CteImportacao = typeof cteImportacoes.$inferSelect;
export type InsertCteImportacao = typeof cteImportacoes.$inferInsert;

// ─── VISÃO DE PERFORMANCE MENSAL ─────────────────────────────────────────────
export const performanceMensal = pgTable("performance_mensal", {
  id: serial("id").primaryKey(),
  mes: integer("mes").notNull(),
  ano: integer("ano").notNull(),
  osGeradas: integer("osGeradas"),
  osExpedicao: integer("osExpedicao"),
  percExpedicao: decimal("percExpedicao", { precision: 5, scale: 2 }),
  metaOsDia: decimal("metaOsDia", { precision: 6, scale: 2 }),
  capacidadeOsDiaMin: decimal("capacidadeOsDiaMin", { precision: 6, scale: 2 }),
  capacidadeOsDiaMax: decimal("capacidadeOsDiaMax", { precision: 6, scale: 2 }),
  deficitFinalizacao: decimal("deficitFinalizacao", { precision: 5, scale: 2 }),
  metaEmbalagemDia: decimal("metaEmbalagemDia", { precision: 6, scale: 2 }),
  producaoEmbalagemDia: decimal("producaoEmbalagemDia", { precision: 6, scale: 2 }),
  metaAcabamentoDia: decimal("metaAcabamentoDia", { precision: 6, scale: 2 }),
  capacidadeAcabamentoDia: decimal("capacidadeAcabamentoDia", { precision: 6, scale: 2 }),
  capacidadeNominalSolda: integer("capacidadeNominalSolda"),
  producaoInternaSolda: integer("producaoInternaSolda"),
  demandaTotalSolda: integer("demandaTotalSolda"),
  osTerceirizadas: integer("osTerceirizadas"),
  metrosTerceirizados: integer("metrosTerceirizados"),
  metaOsGeradas: integer("metaOsGeradas"),
  metaOsExpedicao: integer("metaOsExpedicao"),
  metaProducaoSolda: integer("metaProducaoSolda"),
  metaPercTerceirizacao: decimal("metaPercTerceirizacao", { precision: 5, scale: 2 }),
  numSoldadores: integer("numSoldadores"),
  soldadorSalarioBase: decimal("soldadorSalarioBase", { precision: 10, scale: 2 }),
  soldadorHorasExtras: decimal("soldadorHorasExtras", { precision: 8, scale: 2 }),
  soldadorValorHoraExtra: decimal("soldadorValorHoraExtra", { precision: 8, scale: 2 }),
  soldadorOutrosCustos: decimal("soldadorOutrosCustos", { precision: 10, scale: 2 }),
  custoProdutividadeSolda: decimal("custoProdutividadeSolda", { precision: 12, scale: 2 }),
  gestorSalarioBase: decimal("gestorSalarioBase", { precision: 10, scale: 2 }),
  gestorHorasExtras: decimal("gestorHorasExtras", { precision: 8, scale: 2 }),
  gestorValorHoraExtra: decimal("gestorValorHoraExtra", { precision: 8, scale: 2 }),
  gestorOutrosCustos: decimal("gestorOutrosCustos", { precision: 10, scale: 2 }),
  custoMetroTerceirizado: decimal("custoMetroTerceirizado", { precision: 8, scale: 2 }),
  precoVendaMetro: decimal("precoVendaMetro", { precision: 8, scale: 2 }),
  faturamentoRealizado: decimal("faturamentoRealizado", { precision: 14, scale: 2 }),
  metaFaturamento: decimal("metaFaturamento", { precision: 14, scale: 2 }),
  projetosEntregues: integer("projetosEntregues"),
  projetosNoPrazo: integer("projetosNoPrazo"),
  projetosForaPrazo: integer("projetosForaPrazo"),
  metaEntregaNoPrazoPct: decimal("metaEntregaNoPrazoPct", { precision: 5, scale: 2 }),
  metaRetrabalhoPct: decimal("metaRetrabalhoPct", { precision: 5, scale: 2 }),
  totalPedidos: integer("totalPedidos"),
  observacoes: text("observacoes"),
  destaques: text("destaques"),
  gargalos: text("gargalos"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type PerformanceMensal = typeof performanceMensal.$inferSelect;
export type InsertPerformanceMensal = typeof performanceMensal.$inferInsert;

// ─── Auditoria de Retrabalhos ──────────────────────────────────────────────
export const auditoriaRetrabalhos = pgTable("auditoria_retrabalhos", {
  id: serial("id").primaryKey(),
  retrabalhoId: integer("retrabalhoId"),
  osRetrabalhada: varchar("osRetrabalhada", { length: 32 }),
  osOriginal: varchar("osOriginal", { length: 64 }),
  acao: auditoriaAcaoEnum("acao").notNull(),
  usuarioId: text("usuarioId"), // user.id (Better Auth)
  usuarioNome: varchar("usuarioNome", { length: 128 }),
  usuarioRole: varchar("usuarioRole", { length: 32 }),
  detalhes: text("detalhes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type AuditoriaRetrabalho = typeof auditoriaRetrabalhos.$inferSelect;
export type InsertAuditoriaRetrabalho = typeof auditoriaRetrabalhos.$inferInsert;

// ─── Cargos e Funções ─────────────────────────────────────────────────────────
export const cargosFuncoes = pgTable("cargos_funcoes", {
  id: serial("id").primaryKey(),
  titulo: varchar("titulo", { length: 128 }).notNull(),
  missao: text("missao"),
  responsabilidades: text("responsabilidades"),
  kpis: text("kpis"),
  ferramentas: text("ferramentas"),
  integracao: text("integracao"),
  riscos: text("riscos"),
  requisitos: text("requisitos"),
  condicoes: text("condicoes"),
  imagemDivulgacaoUrl: text("imagemDivulgacaoUrl"),
  imagemDivulgacaoKey: text("imagemDivulgacaoKey"),
  roteiroEntrevista: text("roteiroEntrevista"),
  promptAnaliseIA: text("promptAnaliseIA"),
  createdBy: varchar("createdBy", { length: 128 }),
  updatedBy: varchar("updatedBy", { length: 128 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type CargoFuncao = typeof cargosFuncoes.$inferSelect;
export type InsertCargoFuncao = typeof cargosFuncoes.$inferInsert;

// ─── Módulo de Empacotamento/Expedição ───────────────────────────────────────

export const empacotamentoModelos = pgTable("empacotamento_modelos", {
  id: serial("id").primaryKey(),
  nome: varchar("nome", { length: 128 }).notNull(),
  descricao: text("descricao"),
  modeloCaixaIdPadrao: integer("modeloCaixaIdPadrao"),
  tempoPorM2Min: decimal("tempoPorM2Min", { precision: 8, scale: 2 }),
  valorProdutividadePorMinLetreiro: decimal("valorProdutividadePorMinLetreiro", { precision: 10, scale: 4 }),
  ativo: integer("ativo").notNull().default(1),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type EmpacotamentoModelo = typeof empacotamentoModelos.$inferSelect;
export type InsertEmpacotamentoModelo = typeof empacotamentoModelos.$inferInsert;

export const empacotamentoTabelaPrecos = pgTable("empacotamento_tabela_precos", {
  id: serial("id").primaryKey(),
  modeloId: integer("modeloId").notNull(),
  tipoCaixa: varchar("tipoCaixa", { length: 64 }).notNull(),
  valorComissao: decimal("valorComissao", { precision: 8, scale: 2 }).notNull().default("0"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type EmpacotamentoTabelaPreco = typeof empacotamentoTabelaPrecos.$inferSelect;
export type InsertEmpacotamentoTabelaPreco = typeof empacotamentoTabelaPrecos.$inferInsert;

export const empacotamentoModelosCaixa = pgTable("empacotamento_modelos_caixa", {
  id: serial("id").primaryKey(),
  nome: varchar("nome", { length: 128 }).notNull(),
  descricao: text("descricao"),
  tipoCaixa: varchar("tipoCaixa", { length: 32 }).notNull().default("padronizada"),
  larguraCm: decimal("larguraCm", { precision: 8, scale: 2 }),
  alturaCm: decimal("alturaCm", { precision: 8, scale: 2 }),
  profundidadeCm: decimal("profundidadeCm", { precision: 8, scale: 2 }),
  custoAquisicao: decimal("custoAquisicao", { precision: 10, scale: 2 }).notNull().default("0"),
  custoAquisicaoAtualizadoEm: timestamp("custoAquisicaoAtualizadoEm"),
  tempoPorM2Min: decimal("tempoPorM2Min", { precision: 8, scale: 2 }),
  tempoPorM3Min: decimal("tempoPorM3Min", { precision: 8, scale: 2 }),
  tempoPorMetroArestaMin: decimal("tempoPorMetroArestaMin", { precision: 8, scale: 2 }),
  valorProdutividadePorCm2: decimal("valorProdutividadePorCm2", { precision: 10, scale: 6 }),
  ativo: integer("ativo").notNull().default(1),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type EmpacotamentoModeloCaixa = typeof empacotamentoModelosCaixa.$inferSelect;
export type InsertEmpacotamentoModeloCaixa = typeof empacotamentoModelosCaixa.$inferInsert;

export const empacotamentoChecklistItens = pgTable("empacotamento_checklist_itens", {
  id: serial("id").primaryKey(),
  modeloCaixaId: integer("modeloCaixaId").notNull(),
  ordem: integer("ordem").notNull().default(0),
  descricao: varchar("descricao", { length: 256 }).notNull(),
  obrigatorio: integer("obrigatorio").notNull().default(1),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type EmpacotamentoChecklistItem = typeof empacotamentoChecklistItens.$inferSelect;
export type InsertEmpacotamentoChecklistItem = typeof empacotamentoChecklistItens.$inferInsert;

// Pedidos de empacotamento (fila de despacho)
export const empacotamentoPedidos = pgTable("empacotamento_pedidos", {
  id: serial("id").primaryKey(),
  numeroPedido: varchar("numeroPedido", { length: 64 }).notNull(),
  cliente: varchar("cliente", { length: 256 }).notNull(),
  modeloId: integer("modeloId"),
  modeloNome: varchar("modeloNome", { length: 128 }),
  modeloCaixaId: integer("modeloCaixaId"),
  modeloCaixaNome: varchar("modeloCaixaNome", { length: 128 }),
  tipoCaixa: varchar("tipoCaixa", { length: 64 }).notNull().default(""),
  arquivoUrl: text("arquivoUrl"),
  arquivoKey: text("arquivoKey"),
  arquivoTipo: varchar("arquivoTipo", { length: 16 }),
  kanbanStatus: kanbanStatusEnum("kanbanStatus").notNull().default("aguardando"),
  prazoEntrega: timestamp("prazoEntrega"),
  horarioMaximo: varchar("horarioMaximo", { length: 8 }),
  finalizadoEm: timestamp("finalizadoEm"),
  valorComissao: decimal("valorComissao", { precision: 8, scale: 2 }),
  larguraCm: decimal("larguraCm", { precision: 8, scale: 2 }),
  alturaCm: decimal("alturaCm", { precision: 8, scale: 2 }),
  profundidadeCm: decimal("profundidadeCm", { precision: 8, scale: 2 }),
  pesoKg: decimal("pesoKg", { precision: 8, scale: 2 }),
  metrosQuadrados: decimal("metrosQuadrados", { precision: 10, scale: 4 }),
  cnpjCliente: varchar("cnpjCliente", { length: 32 }),
  cepCliente: varchar("cepCliente", { length: 16 }),
  enderecoCliente: varchar("enderecoCliente", { length: 512 }),
  fotografiaUrl: text("fotografiaUrl"),
  fotografiaKey: text("fotografiaKey"),
  observacoes: text("observacoes"),
  createdBy: integer("createdBy"),
  createdByNome: varchar("createdByNome", { length: 128 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type EmpacotamentoPedido = typeof empacotamentoPedidos.$inferSelect;
export type InsertEmpacotamentoPedido = typeof empacotamentoPedidos.$inferInsert;

export const empacotamentoPedidoUsuarios = pgTable("empacotamento_pedido_usuarios", {
  id: serial("id").primaryKey(),
  pedidoId: integer("pedidoId").notNull(),
  usuarioId: text("usuarioId"), // user.id (Better Auth)
  usuarioNome: varchar("usuarioNome", { length: 128 }).notNull(),
  iniciadoEm: timestamp("iniciadoEm"),
  finalizadoEm: timestamp("finalizadoEm"),
  tempoSegundos: integer("tempoSegundos").default(0),
  ativo: integer("ativo").notNull().default(1),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type EmpacotamentoPedidoUsuario = typeof empacotamentoPedidoUsuarios.$inferSelect;
export type InsertEmpacotamentoPedidoUsuario = typeof empacotamentoPedidoUsuarios.$inferInsert;

export const empacotamentoPedidoFotos = pgTable("empacotamento_pedido_fotos", {
  id: serial("id").primaryKey(),
  pedidoId: integer("pedidoId").notNull(),
  storageKey: text("storageKey").notNull(),
  url: text("url").notNull(),
  usuarioNome: varchar("usuarioNome", { length: 128 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type EmpacotamentoPedidoFoto = typeof empacotamentoPedidoFotos.$inferSelect;
export type InsertEmpacotamentoPedidoFoto = typeof empacotamentoPedidoFotos.$inferInsert;

export const empacotamentoPedidoChecklist = pgTable("empacotamento_pedido_checklist", {
  id: serial("id").primaryKey(),
  pedidoId: integer("pedidoId").notNull(),
  itemId: integer("itemId").notNull(),
  marcado: integer("marcado").notNull().default(0),
  marcadoPor: varchar("marcadoPor", { length: 128 }),
  marcadoEm: timestamp("marcadoEm"),
});
export type EmpacotamentoPedidoChecklistItem = typeof empacotamentoPedidoChecklist.$inferSelect;
export type InsertEmpacotamentoPedidoChecklistItem = typeof empacotamentoPedidoChecklist.$inferInsert;

// ─── Empacotamento v3: Insumos, Precificação e Custo de Funcionário ───────────

export const empacotamentoInsumos = pgTable("empacotamento_insumos", {
  id: serial("id").primaryKey(),
  nome: varchar("nome", { length: 128 }).notNull(),
  unidadeMedida: varchar("unidadeMedida", { length: 32 }).notNull(),
  custoUnitario: decimal("custoUnitario", { precision: 10, scale: 4 }).notNull().default("0"),
  precoAtualizadoEm: timestamp("precoAtualizadoEm"),
  categoria: varchar("categoria", { length: 64 }),
  ativo: integer("ativo").notNull().default(1),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type EmpacotamentoInsumo = typeof empacotamentoInsumos.$inferSelect;
export type InsertEmpacotamentoInsumo = typeof empacotamentoInsumos.$inferInsert;

export const empacotamentoConsumoCaixa = pgTable("empacotamento_consumo_caixa", {
  id: serial("id").primaryKey(),
  modeloCaixaId: integer("modeloCaixaId").notNull(),
  insumoId: integer("insumoId").notNull(),
  quantidadePorCaixa: decimal("quantidadePorCaixa", { precision: 10, scale: 4 }).notNull().default("0"),
  formulaConsumo: varchar("formulaConsumo", { length: 32 }).notNull().default("fixo"),
  fator: decimal("fator", { precision: 8, scale: 4 }).notNull().default("1"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type EmpacotamentoConsumoCaixa = typeof empacotamentoConsumoCaixa.$inferSelect;
export type InsertEmpacotamentoConsumoCaixa = typeof empacotamentoConsumoCaixa.$inferInsert;

export const empacotamentoCustoFuncionario = pgTable("empacotamento_custo_funcionario", {
  id: serial("id").primaryKey(),
  nome: varchar("nome", { length: 128 }).notNull().default("Padrão"),
  salarioMensal: decimal("salarioMensal", { precision: 10, scale: 2 }).notNull().default("0"),
  horasMes: decimal("horasMes", { precision: 6, scale: 2 }).notNull().default("220"),
  custoHora: decimal("custoHora", { precision: 10, scale: 4 }),
  ativo: integer("ativo").notNull().default(1),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type EmpacotamentoCustoFuncionario = typeof empacotamentoCustoFuncionario.$inferSelect;
export type InsertEmpacotamentoCustoFuncionario = typeof empacotamentoCustoFuncionario.$inferInsert;

export const empacotamentoInsumosLetreiro = pgTable("empacotamento_insumos_letreiro", {
  id: serial("id").primaryKey(),
  modeloLetreiId: integer("modeloLetreiId").notNull(),
  insumoId: integer("insumoId").notNull(),
  quantidade: decimal("quantidade", { precision: 10, scale: 4 }).notNull().default("1"),
  fatorM2: decimal("fatorM2", { precision: 10, scale: 4 }),
  observacao: varchar("observacao", { length: 255 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type EmpacotamentoInsumoLetreiro = typeof empacotamentoInsumosLetreiro.$inferSelect;
export type InsertEmpacotamentoInsumoLetreiro = typeof empacotamentoInsumosLetreiro.$inferInsert;

export const empacotamentoCronometroPausas = pgTable("empacotamento_cronometro_pausas", {
  id: serial("id").primaryKey(),
  pedidoUsuarioId: integer("pedidoUsuarioId").notNull(),
  pausadoEm: timestamp("pausadoEm").notNull(),
  retomadoEm: timestamp("retomadoEm"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type EmpacotamentoCronometroPausa = typeof empacotamentoCronometroPausas.$inferSelect;
export type InsertEmpacotamentoCronometroPausa = typeof empacotamentoCronometroPausas.$inferInsert;

export const empacotamentoConfigProdutividade = pgTable("empacotamento_config_produtividade", {
  id: serial("id").primaryKey(),
  valorPorMinuto: decimal("valorPorMinuto", { precision: 10, scale: 4 }).notNull().default("0.15"),
  bonusPorcentagem: decimal("bonusPorcentagem", { precision: 5, scale: 2 }).notNull().default("20.00"),
  penalidadePorcentagem: decimal("penalidadePorcentagem", { precision: 5, scale: 2 }).notNull().default("30.00"),
  descricao: varchar("descricao", { length: 255 }),
  ativo: integer("ativo").notNull().default(1),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type EmpacotamentoConfigProdutividade = typeof empacotamentoConfigProdutividade.$inferSelect;
export type InsertEmpacotamentoConfigProdutividade = typeof empacotamentoConfigProdutividade.$inferInsert;

export const empacotamentoChecklistLetreitoItens = pgTable("empacotamento_checklist_letreiro_itens", {
  id: serial("id").primaryKey(),
  modeloLetreitoId: integer("modeloLetreitoId").notNull(),
  ordem: integer("ordem").notNull().default(0),
  descricao: varchar("descricao", { length: 512 }).notNull(),
  obrigatorio: integer("obrigatorio").notNull().default(1),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type EmpacotamentoChecklistLetreitoItem = typeof empacotamentoChecklistLetreitoItens.$inferSelect;
export type InsertEmpacotamentoChecklistLetreitoItem = typeof empacotamentoChecklistLetreitoItens.$inferInsert;

export const empacotamentoPedidoChecklistLetreiro = pgTable("empacotamento_pedido_checklist_letreiro", {
  id: serial("id").primaryKey(),
  pedidoId: integer("pedidoId").notNull(),
  itemId: integer("itemId").notNull(),
  marcado: integer("marcado").notNull().default(0),
  marcadoPor: varchar("marcadoPor", { length: 128 }),
  marcadoEm: timestamp("marcadoEm"),
});
export type EmpacotamentoPedidoChecklistLetreiro = typeof empacotamentoPedidoChecklistLetreiro.$inferSelect;
export type InsertEmpacotamentoPedidoChecklistLetreiro = typeof empacotamentoPedidoChecklistLetreiro.$inferInsert;

export const empacotamentoSessoes = pgTable("empacotamento_sessoes", {
  id: serial("id").primaryKey(),
  pedidoId: integer("pedidoId").notNull(),
  operadorId: text("operadorId").notNull(), // user.id (Better Auth)
  operadorNome: varchar("operadorNome", { length: 128 }).notNull(),
  iniciadoEm: integer("iniciadoEm").notNull(),
  finalizadoEm: integer("finalizadoEm"),
  totalSegundos: integer("totalSegundos").notNull().default(0),
  status: varchar("status", { length: 32 }).notNull().default("ativo"),
  registradoEm: integer("registradoEm"),
  tempoRegistradoSegundos: integer("tempoRegistradoSegundos"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type EmpacotamentoSessao = typeof empacotamentoSessoes.$inferSelect;
export type InsertEmpacotamentoSessao = typeof empacotamentoSessoes.$inferInsert;

export const empacotamentoSessoesPausas = pgTable("empacotamento_sessoes_pausas", {
  id: serial("id").primaryKey(),
  sessaoId: integer("sessaoId").notNull(),
  pausadoEm: integer("pausadoEm").notNull(),
  retomadoEm: integer("retomadoEm"),
});
export type EmpacotamentoSessaoPausa = typeof empacotamentoSessoesPausas.$inferSelect;
export type InsertEmpacotamentoSessaoPausa = typeof empacotamentoSessoesPausas.$inferInsert;

// ─── SUGESTÕES DE INCORPORAÇÃO NA BASE DE CONHECIMENTO ──────────────────────
export const knowledgeSuggestions = pgTable("knowledge_suggestions", {
  id: serial("id").primaryKey(),
  pergunta: text("pergunta").notNull(),
  conteudoSugerido: text("conteudoSugerido").notNull(),
  fonte: varchar("fonte", { length: 32 }).notNull().default("manual"),
  autorId: text("autorId"), // user.id (Better Auth)
  autorNome: varchar("autorNome", { length: 128 }),
  status: varchar("status", { length: 32 }).notNull().default("pendente"),
  tituloSugerido: varchar("tituloSugerido", { length: 256 }),
  categoriaSugerida: varchar("categoriaSugerida", { length: 64 }),
  observacaoMaster: text("observacaoMaster"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type KnowledgeSuggestion = typeof knowledgeSuggestions.$inferSelect;
export type InsertKnowledgeSuggestion = typeof knowledgeSuggestions.$inferInsert;

// ─── Ações Corretivas de Retrabalho ──────────────────────────────────────────
export const acoesCorretivas = pgTable("acoes_corretivas", {
  id: serial("id").primaryKey(),
  retrabalhoid: integer("retrabalhoid").notNull(),
  status: acaoCorretivaStatusEnum("status").notNull().default("aberto"),
  acaoTomada: text("acaoTomada"),
  responsavel: varchar("responsavel", { length: 128 }),
  prazoResolucao: timestamp("prazoResolucao"),
  dataResolucao: timestamp("dataResolucao"),
  custoAdicional: decimal("custoAdicional", { precision: 10, scale: 2 }).default("0"),
  observacoes: text("observacoes"),
  registradoPor: varchar("registradoPor", { length: 128 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type AcaoCorretiva = typeof acoesCorretivas.$inferSelect;
export type InsertAcaoCorretiva = typeof acoesCorretivas.$inferInsert;

// ─── Planos de Ação para Reincidências ────────────────────────────────────────
export const planosAcao = pgTable("planos_acao", {
  id: serial("id").primaryKey(),
  codigoErro: varchar("codigoErro", { length: 20 }).notNull(),
  setor: varchar("setor", { length: 64 }),
  titulo: varchar("titulo", { length: 256 }).notNull(),
  problemaRaiz: text("problemaRaiz"),
  acoesPreventivas: text("acoesPreventivas"),
  responsavel: varchar("responsavel", { length: 128 }),
  prazo: timestamp("prazo"),
  status: planoAcaoStatusEnum("status").notNull().default("pendente"),
  reincidenciasNaAbertura: integer("reincidenciasNaAbertura").default(0),
  reincidenciasAposPlano: integer("reincidenciasAposPlano").default(0),
  errosPrevenidos: text("errosPrevenidos"),
  errosResolvidos: text("errosResolvidos"),
  metodologia: varchar("metodologia", { length: 32 }).default("ambos"),
  codigosErro: text("codigosErro"),
  criadoPor: varchar("criadoPor", { length: 128 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type PlanoAcao = typeof planosAcao.$inferSelect;
export type InsertPlanoAcao = typeof planosAcao.$inferInsert;

// ─── Causas Ishikawa (6M) por Plano de Ação ─────────────────────────────────
export const ishikawaCausas = pgTable("ishikawa_causas", {
  id: serial("id").primaryKey(),
  planoId: integer("planoId").notNull(),
  categoria: ishikawaCategoriaEnum("categoria").notNull(),
  causa: text("causa").notNull(),
  prioridade: prioridadeEnum("prioridade").default("media"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type IshikawaCausa = typeof ishikawaCausas.$inferSelect;
export type InsertIshikawaCausa = typeof ishikawaCausas.$inferInsert;

// ─── Ações 5W2H por Plano de Ação ────────────────────────────────────────────
export const acoes5w2h = pgTable("acoes_5w2h", {
  id: serial("id").primaryKey(),
  planoId: integer("planoId").notNull(),
  what: text("what").notNull(),
  why: text("why"),
  where: varchar("where", { length: 128 }),
  who: varchar("who", { length: 128 }),
  when: varchar("when", { length: 64 }),
  how: text("how"),
  howMuch: varchar("howMuch", { length: 64 }),
  status: acao5w2hStatusEnum("status").default("pendente"),
  causaId: integer("causaId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type Acao5w2h = typeof acoes5w2h.$inferSelect;
export type InsertAcao5w2h = typeof acoes5w2h.$inferInsert;

// ─── Metas de Retrabalho ──────────────────────────────────────────────────────
export const metasRetrabalho = pgTable("metas_retrabalho", {
  id: serial("id").primaryKey(),
  ano: integer("ano").notNull(),
  mes: integer("mes"),
  metaMaxRetrabalhosMes: integer("metaMaxRetrabalhosMes"),
  metaMaxCustoMes: decimal("metaMaxCustoMes", { precision: 12, scale: 2 }),
  metaMaxPercFaturamento: decimal("metaMaxPercFaturamento", { precision: 5, scale: 2 }),
  metaMaxPercEvitaveis: decimal("metaMaxPercEvitaveis", { precision: 5, scale: 2 }),
  metaMinResolucaoDias: integer("metaMinResolucaoDias"),
  metaMaxReincidencias: integer("metaMaxReincidencias"),
  metasPorSetor: text("metasPorSetor"),
  observacoes: text("observacoes"),
  criadoPor: varchar("criadoPor", { length: 128 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type MetaRetrabalho = typeof metasRetrabalho.$inferSelect;
export type InsertMetaRetrabalho = typeof metasRetrabalho.$inferInsert;

// ─── Alertas do Sistema ───────────────────────────────────────────────────────
export const alertasSistema = pgTable("alertas_sistema", {
  id: serial("id").primaryKey(),
  tipo: alertaTipoEnum("tipo").notNull(),
  severidade: alertaSeveridadeEnum("severidade").notNull().default("aviso"),
  titulo: varchar("titulo", { length: 256 }).notNull(),
  descricao: text("descricao"),
  referenciaId: integer("referenciaId"),
  referenciaTipo: varchar("referenciaTipo", { length: 64 }),
  referenciaExtra: varchar("referenciaExtra", { length: 256 }),
  status: alertaStatusEnum("status").notNull().default("ativo"),
  destinatario: varchar("destinatario", { length: 128 }),
  lidoPor: varchar("lidoPor", { length: 128 }),
  lidoEm: timestamp("lidoEm"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type AlertaSistema = typeof alertasSistema.$inferSelect;
export type InsertAlertaSistema = typeof alertasSistema.$inferInsert;

// ─── BIBLIOTECA DE ARQUIVOS (Base de Conhecimento) ──────────────────────────
export const bibliotecaArquivos = pgTable("biblioteca_arquivos", {
  id: serial("id").primaryKey(),
  nome: varchar("nome", { length: 256 }).notNull(),
  descricao: text("descricao"),
  categoria: varchar("categoria", { length: 64 }).notNull().default("Geral"),
  subcategoria: varchar("subcategoria", { length: 64 }),
  tags: text("tags"),
  fileKey: varchar("fileKey", { length: 512 }).notNull(),
  fileUrl: varchar("fileUrl", { length: 1024 }).notNull(),
  fileName: varchar("fileName", { length: 256 }).notNull(),
  mimeType: varchar("mimeType", { length: 128 }).notNull(),
  fileSize: integer("fileSize").notNull().default(0),
  uploadedBy: varchar("uploadedBy", { length: 128 }),
  visualizacoes: integer("visualizacoes").notNull().default(0),
  conteudoExtraido: text("conteudoExtraido"), // mediumtext (MySQL) → text (Postgres)
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type BibliotecaArquivo = typeof bibliotecaArquivos.$inferSelect;
export type InsertBibliotecaArquivo = typeof bibliotecaArquivos.$inferInsert;

// ─── CACHE CURVA ABC (ERP Mubisys) ──────────────────────────────────────────
export const abcCache = pgTable("abc_cache", {
  id: serial("id").primaryKey(),
  mes: integer("mes").notNull(),
  ano: integer("ano").notNull(),
  tipo: abcTipoEnum("tipo").notNull(),
  dados: text("dados").notNull(), // JSON: [{nome, total, count, pct, pctAcum, classe}]
  totalOs: integer("totalOs").default(0),
  faturamentoTotal: decimal("faturamentoTotal", { precision: 14, scale: 2 }),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type AbcCache = typeof abcCache.$inferSelect;
export type InsertAbcCache = typeof abcCache.$inferInsert;
// Linhas de OS faturadas do MubiSys, preservadas para Curva ABC e impacto de preços.
export const mubisysVendasItens = pgTable("mubisys_vendas_itens", {
  id: serial("id").primaryKey(),
  osId: integer("os_id").notNull(),
  osNumero: integer("os_numero"),
  itemId: integer("item_id").notNull(),
  faturadaEm: varchar("faturada_em", { length: 32 }).notNull(),
  mes: integer("mes").notNull(),
  ano: integer("ano").notNull(),
  produtoId: integer("produto_id"),
  modeloId: integer("modelo_id"),
  variacaoId: integer("variacao_id"),
  skuErp: varchar("sku_erp", { length: 120 }),
  nome: varchar("nome", { length: 256 }).notNull(),
  modeloNome: varchar("modelo_nome", { length: 256 }),
  variacaoNome: varchar("variacao_nome", { length: 256 }),
  quantidade: decimal("quantidade", { precision: 14, scale: 6 }).notNull().default("1"),
  faturamento: decimal("faturamento", { precision: 14, scale: 2 }).notNull().default("0"),
  atualizadoEm: timestamp("atualizado_em").defaultNow().notNull(),
}, table => ({
  osItemIdx: uniqueIndex("mubisys_vendas_itens_os_item_idx").on(table.osId, table.itemId),
  periodoSkuIdx: index("mubisys_vendas_itens_periodo_sku_idx").on(table.ano, table.mes, table.skuErp),
  periodoModeloIdx: index("mubisys_vendas_itens_periodo_modelo_idx").on(table.ano, table.mes, table.modeloId),
  periodoVariacaoIdx: index("mubisys_vendas_itens_periodo_variacao_idx").on(table.ano, table.mes, table.variacaoId),
  faturadaIdx: index("mubisys_vendas_itens_faturada_idx").on(table.faturadaEm),
}));
export type MubisysVendasItem = typeof mubisysVendasItens.$inferSelect;
export type InsertMubisysVendasItem = typeof mubisysVendasItens.$inferInsert;

export const mubisysVendasSyncStatus = pgTable("mubisys_vendas_sync_status", {
  chave: varchar("chave", { length: 16 }).primaryKey(),
  mes: integer("mes").notNull(),
  ano: integer("ano").notNull(),
  status: varchar("status", { length: 16 }).notNull().default("nunca"),
  ultimaTentativaEm: timestamp("ultima_tentativa_em"),
  ultimaSincronizacaoEm: timestamp("ultima_sincronizacao_em"),
  ordensSincronizadas: integer("ordens_sincronizadas").notNull().default(0),
  linhasSincronizadas: integer("linhas_sincronizadas").notNull().default(0),
  linhasSemValor: integer("linhas_sem_valor").notNull().default(0),
  faturamentoTotal: decimal("faturamento_total", { precision: 16, scale: 2 }).notNull().default("0"),
  ultimoErro: text("ultimo_erro"),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
export type MubisysVendasSyncStatus = typeof mubisysVendasSyncStatus.$inferSelect;

// ─── METAS OPERACIONAIS ──────────────────────────────────────────────────────
export const metasOperacionais = pgTable("metas_operacionais", {
  id: serial("id").primaryKey(),
  anoVigencia: integer("anoVigencia"),
  metaEntregaNoPrazoPct: decimal("metaEntregaNoPrazoPct", { precision: 5, scale: 2 }).default("90.00"),
  metaMaxRetrabalhosMes: integer("metaMaxRetrabalhosMes"),
  metaMaxRetrabalhoPct: decimal("metaMaxRetrabalhoPct", { precision: 5, scale: 2 }).default("5.00"),
  metaFaturamentoMensal: decimal("metaFaturamentoMensal", { precision: 14, scale: 2 }).default("425000.00"),
  metaFaturamentoAnual: decimal("metaFaturamentoAnual", { precision: 16, scale: 2 }),
  metaLucratividadePct: decimal("metaLucratividadePct", { precision: 5, scale: 2 }),
  metaLucratividadeValor: decimal("metaLucratividadeValor", { precision: 14, scale: 2 }),
  metaLucratividadeAnual: decimal("metaLucratividadeAnual", { precision: 16, scale: 2 }),
  metaMetrosSoldadosMes: integer("metaMetrosSoldadosMes"),
  metaCapacidadeSoldaMin: integer("metaCapacidadeSoldaMin"),
  metaCapacidadeSoldaMax: integer("metaCapacidadeSoldaMax"),
  numSoldadores: integer("numSoldadores"),
  metaMediaSoldaPorSoldador: decimal("metaMediaSoldaPorSoldador", { precision: 10, scale: 2 }),
  metaMaxPrejuizoRetrabalhoMes: decimal("metaMaxPrejuizoRetrabalhoMes", { precision: 12, scale: 2 }),
  metaMaxPrejuizoRetrabalhoPct: decimal("metaMaxPrejuizoRetrabalhoPct", { precision: 5, scale: 2 }),
  metaOsPorColaboradorDia: decimal("metaOsPorColaboradorDia", { precision: 6, scale: 2 }),
  metaRetrabalhosPorColaboradorMes: integer("metaRetrabalhosPorColaboradorMes"),
  metaTicketMedio: decimal("metaTicketMedio", { precision: 10, scale: 2 }).default("3000.00"),
  metaOsGeradasMes: integer("metaOsGeradasMes"),
  metaMaxMetrosTerceirizadosMes: integer("metaMaxMetrosTerceirizadosMes"),
  metaMaxPercTerceirizacao: decimal("metaMaxPercTerceirizacao", { precision: 5, scale: 2 }),
  observacoes: text("observacoes"),
  ativo: boolean("ativo").notNull().default(true),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type MetasOperacionais = typeof metasOperacionais.$inferSelect;
export type InsertMetasOperacionais = typeof metasOperacionais.$inferInsert;

// ─── FINANCEIRO MENSAL ────────────────────────────────────────────────────────
export const financeiroMensal = pgTable("financeiro_mensal", {
  id: serial("id").primaryKey(),
  mes: integer("mes").notNull(),
  ano: integer("ano").notNull(),
  faturamentoOficial: decimal("faturamentoOficial", { precision: 14, scale: 2 }),
  despesasFixas: decimal("despesasFixas", { precision: 14, scale: 2 }),
  despesasVariaveis: decimal("despesasVariaveis", { precision: 14, scale: 2 }),
  numColaboradores: integer("numColaboradores"),
  lucroBruto: decimal("lucroBruto", { precision: 14, scale: 2 }),
  lucroLiquido: decimal("lucroLiquido", { precision: 14, scale: 2 }),
  impostoDas: decimal("impostoDas", { precision: 14, scale: 2 }),
  impostoIcmsDifal: decimal("impostoIcmsDifal", { precision: 14, scale: 2 }),
  impostoDaems: decimal("impostoDaems", { precision: 14, scale: 2 }),
  comissoesBv: decimal("comissoesBv", { precision: 14, scale: 2 }),
  produtividadeSolda: decimal("produtividadeSolda", { precision: 14, scale: 2 }),
  freteRetrabalho: decimal("freteRetrabalho", { precision: 14, scale: 2 }),
  devSoftware: decimal("devSoftware", { precision: 14, scale: 2 }),
  receitaOperacionalOs: decimal("receitaOperacionalOs", { precision: 14, scale: 2 }),
  resultadoEfetivo: decimal("resultadoEfetivo", { precision: 14, scale: 2 }),
  saldoMes: decimal("saldoMes", { precision: 14, scale: 2 }),
  tl1: decimal("tl1", { precision: 14, scale: 2 }),
  tl2: decimal("tl2", { precision: 14, scale: 2 }),
  tl3: decimal("tl3", { precision: 14, scale: 2 }),
  notas: text("notas"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type FinanceiroMensal = typeof financeiroMensal.$inferSelect;
export type InsertFinanceiroMensal = typeof financeiroMensal.$inferInsert;

// ─── OBSERVAÇÕES FINANCEIRAS MENSAIS ─────────────────────────────────────────
export const observacoesFinanceirasMensais = pgTable("observacoes_financeiras_mensais", {
  id: serial("id").primaryKey(),
  mes: integer("mes").notNull(),
  ano: integer("ano").notNull(),
  observacoesManuais: text("observacoes_manuais"),
  analiseIa: text("analise_ia"),
  contextosEspecificos: text("contextos_especificos"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type ObservacoesFinanceirasMensais = typeof observacoesFinanceirasMensais.$inferSelect;

// ─── DESEMPENHO POR COLABORADOR MENSAL ───────────────────────────────────────
export const desempenhoColaboradorMensal = pgTable("desempenho_colaborador_mensal", {
  id: serial("id").primaryKey(),
  nome: varchar("nome", { length: 120 }).notNull(),
  categoria: varchar("categoria", { length: 40 }).notNull(),
  mes: integer("mes").notNull(),
  ano: integer("ano").notNull(),
  numFaltas: integer("numFaltas").default(0),
  metrosSoldados: decimal("metrosSoldados", { precision: 10, scale: 2 }),
  numRetrabalhos: integer("numRetrabalhos").default(0),
  numPropostas: integer("numPropostas").default(0),
  numVendas: integer("numVendas").default(0),
  faturamentoVendedor: decimal("faturamentoVendedor", { precision: 14, scale: 2 }),
  ticketMedioVendedor: decimal("ticketMedioVendedor", { precision: 12, scale: 2 }),
  numTrabalhos: integer("numTrabalhos").default(0),
  notas: text("notas"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type DesempenhoColaboradorMensal = typeof desempenhoColaboradorMensal.$inferSelect;
export type InsertDesempenhoColaboradorMensal = typeof desempenhoColaboradorMensal.$inferInsert;

// Estoque operacional de perfis. O saldo corrente é sempre calculado como
// estoqueInicial + soma dos movimentos, mantendo ajustes e baixas de O.S.
// rastreáveis. `mubisysMateriaPrimaId` fica opcional porque existem perfis
// observados nas composições que ainda não têm cadastro correspondente no ERP.
export const perfilEstoqueItens = pgTable(
  "perfil_estoque_itens",
  {
    id: serial("id").primaryKey(),
    chave: varchar("chave", { length: 160 }).notNull().unique(),
    mubisysMateriaPrimaId: integer("mubisys_materia_prima_id"),
    nome: varchar("nome", { length: 320 }).notNull(),
    familia: varchar("familia", { length: 64 }).notNull(),
    unidade: varchar("unidade", { length: 8 }).notNull().default("m"),
    estoqueInicial: decimal("estoque_inicial", { precision: 16, scale: 4 })
      .notNull()
      .default("0"),
    alvoDoisMeses: decimal("alvo_dois_meses", { precision: 16, scale: 4 }),
    horizonteMeses: integer("horizonte_meses").notNull().default(2),
    estoqueMinimo: decimal("estoque_minimo", { precision: 16, scale: 4 }),
    estoqueMedio: decimal("estoque_medio", { precision: 16, scale: 4 }),
    consumoMensalHistorico: decimal("consumo_mensal_historico", {
      precision: 16,
      scale: 4,
    }),
    kgPorMetro: decimal("kg_por_metro", { precision: 14, scale: 6 }),
    statusCatalogo: varchar("status_catalogo", { length: 24 })
      .notNull()
      .default("ativo"),
    ativo: boolean("ativo").notNull().default(true),
    observacao: text("observacao"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  table => ({
    familiaIdx: index("perfil_estoque_itens_familia_idx").on(
      table.familia,
      table.ativo
    ),
    materiaPrimaIdx: index("perfil_estoque_itens_materia_prima_idx").on(
      table.mubisysMateriaPrimaId
    ),
  })
);
export type PerfilEstoqueItem = typeof perfilEstoqueItens.$inferSelect;
export type InsertPerfilEstoqueItem = typeof perfilEstoqueItens.$inferInsert;

export const perfilEstoqueMovimentos = pgTable(
  "perfil_estoque_movimentos",
  {
    id: serial("id").primaryKey(),
    perfilItemId: integer("perfil_item_id")
      .notNull()
      .references(() => perfilEstoqueItens.id, { onDelete: "restrict" }),
    tipo: varchar("tipo", { length: 24 }).notNull(),
    quantidade: decimal("quantidade", { precision: 16, scale: 4 }).notNull(),
    unidade: varchar("unidade", { length: 8 }).notNull(),
    osMubisysId: integer("os_mubisys_id"),
    osNumero: varchar("os_numero", { length: 32 }),
    osItemId: integer("os_item_id"),
    origemChave: varchar("origem_chave", { length: 220 }).notNull().unique(),
    descricao: text("descricao"),
    criadoPor: varchar("criado_por", { length: 160 }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  table => ({
    perfilDataIdx: index("perfil_estoque_movimentos_perfil_data_idx").on(
      table.perfilItemId,
      table.createdAt
    ),
    osIdx: index("perfil_estoque_movimentos_os_idx").on(table.osMubisysId),
  })
);
export type PerfilEstoqueMovimento =
  typeof perfilEstoqueMovimentos.$inferSelect;
export type InsertPerfilEstoqueMovimento =
  typeof perfilEstoqueMovimentos.$inferInsert;

// Bobinas/slitters medidos durante um inventário físico. Várias bobinas podem
// pertencer ao mesmo perfil; a soma pode ser aplicada ao ledger como um novo
// saldo físico sem perder as baixas de O.S. posteriores.
export const perfilEstoqueBobinas = pgTable(
  "perfil_estoque_bobinas",
  {
    id: serial("id").primaryKey(),
    perfilItemId: integer("perfil_item_id")
      .notNull()
      .references(() => perfilEstoqueItens.id, { onDelete: "restrict" }),
    identificacao: varchar("identificacao", { length: 120 }).notNull(),
    metodo: varchar("metodo", { length: 24 }).notNull(),
    diametroExternoMm: decimal("diametro_externo_mm", {
      precision: 12,
      scale: 3,
    }),
    diametroInternoMm: decimal("diametro_interno_mm", {
      precision: 12,
      scale: 3,
    }),
    espessuraMm: decimal("espessura_mm", { precision: 10, scale: 4 }),
    pesoKg: decimal("peso_kg", { precision: 14, scale: 4 }),
    comprimentoMetros: decimal("comprimento_metros", {
      precision: 16,
      scale: 4,
    }).notNull(),
    observacao: text("observacao"),
    ativo: boolean("ativo").notNull().default(true),
    contadoPor: varchar("contado_por", { length: 160 }),
    contadoEm: timestamp("contado_em").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  table => ({
    perfilAtivoIdx: index("perfil_estoque_bobinas_perfil_ativo_idx").on(
      table.perfilItemId,
      table.ativo
    ),
  })
);
export type PerfilEstoqueBobina = typeof perfilEstoqueBobinas.$inferSelect;
export type InsertPerfilEstoqueBobina =
  typeof perfilEstoqueBobinas.$inferInsert;

// Uma linha por O.S. vista pelo sincronizador. Pendências ficam explícitas
// para o comprador corrigir o vínculo/BOM antes de considerar o estoque exato.
export const perfilEstoqueOs = pgTable(
  "perfil_estoque_os",
  {
    osMubisysId: integer("os_mubisys_id").primaryKey(),
    osNumero: varchar("os_numero", { length: 32 }).notNull(),
    status: varchar("status", { length: 32 }).notNull(),
    itensTotal: integer("itens_total").notNull().default(0),
    itensMapeados: integer("itens_mapeados").notNull().default(0),
    linhasConsumo: integer("linhas_consumo").notNull().default(0),
    pendenciasJson: jsonb("pendencias_json")
      .$type<string[]>()
      .notNull()
      .default([]),
    processadoEm: timestamp("processado_em").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  table => ({
    statusDataIdx: index("perfil_estoque_os_status_data_idx").on(
      table.status,
      table.processadoEm
    ),
  })
);
export type PerfilEstoqueOs = typeof perfilEstoqueOs.$inferSelect;

// ─── METAS DE PRODUTOS ────────────────────────────────────────────────────────
export const metaProdutos = pgTable("meta_produtos", {
  id: serial("id").primaryKey(),
  nomeProduto: varchar("nomeProduto", { length: 256 }).notNull(),
  codigoProduto: varchar("codigoProduto", { length: 64 }),
  metaParticipacaoPct: decimal("metaParticipacaoPct", { precision: 5, scale: 2 }).notNull().default("0"),
  ativo: boolean("ativo").default(true).notNull(),
  observacao: text("observacao"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type MetaProduto = typeof metaProdutos.$inferSelect;
export type InsertMetaProduto = typeof metaProdutos.$inferInsert;

// ─── METAS COMERCIAIS POR VENDEDOR ───────────────────────────────────────────
export const metasComerciais = pgTable("metas_comerciais", {
  id: serial("id").primaryKey(),
  vendedor: varchar("vendedor", { length: 256 }).notNull(),
  mes: integer("mes").notNull(),
  ano: integer("ano").notNull(),
  metaCotacoes: integer("metaCotacoes"),
  metaVendas: integer("metaVendas"),
  metaFaturamento: decimal("metaFaturamento", { precision: 14, scale: 2 }),
  metaConversao: decimal("metaConversao", { precision: 5, scale: 2 }),
  metaTicketMedio: decimal("metaTicketMedio", { precision: 12, scale: 2 }),
  metaOsGeradas: integer("metaOsGeradas"),
  metaClientesNovos: integer("metaClientesNovos"),
  metaOsNovos: integer("metaOsNovos"),
  metaCotacoesNovos: integer("metaCotacoesNovos"),
  metaFaturamentoNovos: decimal("metaFaturamentoNovos", { precision: 14, scale: 2 }),
  metaTaxaFaturamento: decimal("metaTaxaFaturamento", { precision: 5, scale: 2 }),
  metaTaxaFaturamentoNovos: decimal("metaTaxaFaturamentoNovos", { precision: 5, scale: 2 }),
  metaConversaoNovos: decimal("metaConversaoNovos", { precision: 5, scale: 2 }),
  metaTicketMedioNovos: decimal("metaTicketMedioNovos", { precision: 12, scale: 2 }),
  metaValorOrcado: decimal("metaValorOrcado", { precision: 14, scale: 2 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type MetaComercial = typeof metasComerciais.$inferSelect;
export type InsertMetaComercial = typeof metasComerciais.$inferInsert;

// ─── HISTÓRICO DE OS (Relatório de Vendas) ───────────────────────────────────
export const historicoOs = pgTable("historico_os", {
  id: serial("id").primaryKey(),
  osNumero: varchar("osNumero", { length: 32 }),
  tipoOs: varchar("tipoOs", { length: 64 }),
  empresa: varchar("empresa", { length: 256 }),
  trabalho: text("trabalho"),
  logistica: varchar("logistica", { length: 128 }),
  dataAprovacao: varchar("dataAprovacao", { length: 32 }),
  dataEntrega: varchar("dataEntrega", { length: 32 }),
  dataFaturamento: varchar("dataFaturamento", { length: 32 }),
  status: varchar("status", { length: 64 }),
  vendedor: varchar("vendedor", { length: 256 }),
  valorTotal: decimal("valorTotal", { precision: 14, scale: 2 }),
  descontos: decimal("descontos", { precision: 14, scale: 2 }),
  valorOs: decimal("valorOs", { precision: 14, scale: 2 }),
  materiaPrima: decimal("materiaPrima", { precision: 14, scale: 2 }),
  custoFixo: decimal("custoFixo", { precision: 14, scale: 2 }),
  maoDeObra: decimal("maoDeObra", { precision: 14, scale: 2 }),
  tarifasFinanceiras: decimal("tarifasFinanceiras", { precision: 14, scale: 2 }),
  comissoesInternas: decimal("comissoesInternas", { precision: 14, scale: 2 }),
  comissoesExternas: decimal("comissoesExternas", { precision: 14, scale: 2 }),
  terceirizados: decimal("terceirizados", { precision: 14, scale: 2 }),
  tributos: decimal("tributos", { precision: 14, scale: 2 }),
  custosTotal: decimal("custosTotal", { precision: 14, scale: 2 }),
  resultadoReais: decimal("resultadoReais", { precision: 14, scale: 2 }),
  resultadoPct: decimal("resultadoPct", { precision: 7, scale: 2 }),
  contribuicaoReais: decimal("contribuicaoReais", { precision: 14, scale: 2 }),
  contribuicaoPct: decimal("contribuicaoPct", { precision: 7, scale: 2 }),
  // Cidade/Estado do cliente, resolvidos por cruzamento com o cadastro de
  // clientes na importação (o relatório de vendas do ERP não traz endereço)
  // — usados pela Análise Geográfica em comercial/geografia.
  cidade: varchar("cidade", { length: 128 }),
  estado: varchar("estado", { length: 2 }),
  // Celular do primeiro contato ativo do cliente (os.cliente_contato[0] da API MubiSys, mesmo
  // campo de onde vem cidade/estado acima) — adicionado em 2026-09-21 para o Guia de
  // Fornecedores (server/routers/guiaFornecedores.ts). Populado por scheduled-sync-historico.ts
  // dali pra frente; OS mais antigas ficam NULL até o backfill (server/scripts/backfill-telefone-historico.ts).
  telefone: varchar("telefone", { length: 32 }),
  clienteId: integer("clienteId"),
  mes: integer("mes").notNull(),
  ano: integer("ano").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (t) => ({
  mesAnoIdx: index("historico_os_mes_ano_idx").on(t.mes, t.ano),
  estadoIdx: index("historico_os_estado_idx").on(t.estado),
  // Permite upsert idempotente por OS (sync incremental) — sem isso, rodar o
  // sync duas vezes pro mesmo mês duplicava toda OS já importada.
  osNumeroIdx: uniqueIndex("historico_os_os_numero_idx").on(t.osNumero),
}));
export type HistoricoOs = typeof historicoOs.$inferSelect;
export type InsertHistoricoOs = typeof historicoOs.$inferInsert;

// ─── HISTÓRICO DE ORÇAMENTOS ──────────────────────────────────────────────────
export const historicoOrcamentos = pgTable("historico_orcamentos", {
  id: serial("id").primaryKey(),
  orcNumero: varchar("orcNumero", { length: 32 }),
  empresa: varchar("empresa", { length: 256 }),
  trabalho: text("trabalho"),
  dataCadastro: varchar("dataCadastro", { length: 32 }),
  validade: varchar("validade", { length: 32 }),
  vendedor: varchar("vendedor", { length: 256 }),
  status: varchar("status", { length: 64 }),
  motivoCancelamento: text("motivoCancelamento"),
  total: decimal("total", { precision: 14, scale: 2 }),
  custosTotal: decimal("custosTotal", { precision: 14, scale: 2 }),
  margemLiquida: decimal("margemLiquida", { precision: 14, scale: 2 }),
  // id do cliente no MubiSys (gravado pela sync) e telefone do cadastro dele (gravado só pelo backfill).
  clienteId: integer("clienteId"),
  // Itens como vieram do MubiSys; permite segmentar propostas por evidência
  // explícita de pintura, colagem de acrílico e LED, sem classificar pelo título.
  itensJson: jsonb("itensJson").$type<{
    origem: "mubisys_detalhe";
    confirmado: true;
    itens: Array<{ item?: string | null; modelo?: string | null; variacao?: string | null; descricao?: string | null; quantidade?: number | null; valor_total?: number | null }>;
  } | null>(),
  telefone: varchar("telefone", { length: 32 }),
  mes: integer("mes").notNull(),
  ano: integer("ano").notNull(),
  cidade: varchar("cidade", { length: 128 }),
  estado: varchar("estado", { length: 2 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (t) => ({
  mesAnoIdx: index("historico_orcamentos_mes_ano_idx").on(t.mes, t.ano),
  orcNumeroIdx: uniqueIndex("historico_orcamentos_orc_numero_idx").on(t.orcNumero),
  estadoIdx: index("historico_orcamentos_estado_idx").on(t.estado),
}));
// Espelho do cadastro de clientes do MubiSys (id, nomes e o melhor telefone de WhatsApp), mantido pela sync
// server/sync/clientes-mubisys.ts. As campanhas usam para completar o telefone de OS/orçamentos antigos.
export const mubisysClientesCache = pgTable("mubisys_clientes_cache", {
  id: integer("id").primaryKey(),
  nomeFantasia: varchar("nome_fantasia", { length: 256 }),
  razaoSocial: varchar("razao_social", { length: 256 }),
  telefone: varchar("telefone", { length: 32 }),
  referralContactName: varchar("referral_contact_name", { length: 256 }),
  referralContactPhone: varchar("referral_contact_phone", { length: 32 }),
  atualizadoEm: timestamp("atualizado_em").defaultNow().notNull(),
});
export type MubisysClienteCache = typeof mubisysClientesCache.$inferSelect;

export type HistoricoOrcamento = typeof historicoOrcamentos.$inferSelect;
export type InsertHistoricoOrcamento = typeof historicoOrcamentos.$inferInsert;

// ─── CRM Comercial ────────────────────────────────────────────────────────────

export const crmReferralRequests = pgTable("crm_referral_requests", {
  id: serial("id").primaryKey(),
  month: varchar("month", { length: 7 }).notNull(),
  customerKey: text("customer_key").notNull(),
  company: varchar("company", { length: 256 }).notNull(),
  contactName: varchar("contact_name", { length: 256 }),
  phone: varchar("phone", { length: 32 }),
  kind: varchar("kind", { length: 8 }).$type<"purchase" | "quote">().notNull(),
  eventDate: date("event_date").notNull(),
  mubiCustomerId: integer("mubi_customer_id"),
  requestedBy: text("requested_by").references(() => user.id, { onDelete: "set null" }),
  requestedAt: timestamp("requested_at", { withTimezone: true }).defaultNow().notNull(),
  outcome: varchar("outcome", { length: 8 }).$type<"pending" | "none" | "received">().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, t => ({
  monthCustomer: uniqueIndex("crm_referral_requests_month_customer_idx").on(t.month, t.customerKey),
  kindCheck: check("crm_referral_request_kind_check", sql`${t.kind} in ('purchase', 'quote')`),
  outcomeCheck: check("crm_referral_request_outcome_check", sql`${t.outcome} in ('pending', 'none', 'received')`),
}));

export const crmReferrals = pgTable("crm_referrals", {
  id: serial("id").primaryKey(),
  requestId: integer("request_id").notNull().references(() => crmReferralRequests.id),
  phone: varchar("phone", { length: 13 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  mubiCustomerId: integer("mubi_customer_id"),
  customerName: varchar("customer_name", { length: 256 }),
  quoteAt: timestamp("quote_at", { withTimezone: true }),
  purchaseAt: timestamp("purchase_at", { withTimezone: true }),
}, t => ({
  requestIdx: index("crm_referrals_request_idx").on(t.requestId),
  phoneIdx: uniqueIndex("crm_referrals_phone_idx").on(t.phone),
  customerIdx: uniqueIndex("crm_referrals_mubi_customer_idx").on(t.mubiCustomerId),
  phoneCheck: check("crm_referrals_phone_check", sql`${t.phone} ~ '^55[0-9]{10,11}$'`),
}));

export const crmReferralSync = pgTable("crm_referral_sync", {
  id: integer("id").primaryKey(),
  lastSyncAt: timestamp("last_sync_at", { withTimezone: true }),
});

export const crmMetas = pgTable("crm_metas", {
  id: serial("id").primaryKey(),
  vendedor: varchar("vendedor", { length: 128 }).notNull(),
  mes: integer("mes").notNull(),
  ano: integer("ano").notNull(),
  metaValor: decimal("metaValor", { precision: 14, scale: 2 }).default("0").notNull(),
  metaQtdOs: integer("metaQtdOs").default(0).notNull(),
  usuarioVinculadoId: text("usuarioVinculadoId"), // user.id (Better Auth)
  usuarioVinculadoNome: varchar("usuarioVinculadoNome", { length: 128 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type CrmMeta = typeof crmMetas.$inferSelect;
export type InsertCrmMeta = typeof crmMetas.$inferInsert;

export const crmContatos = pgTable("crm_contatos", {
  id: serial("id").primaryKey(),
  orcamentoId: varchar("orcamentoId", { length: 32 }).notNull(),
  vendedor: varchar("vendedor", { length: 128 }).notNull(),
  empresa: varchar("empresa", { length: 256 }).notNull(),
  numeroContato: integer("numeroContato").notNull(),
  canal: crmCanalEnum("canal").default("whatsapp").notNull(),
  observacao: text("observacao"),
  contatadoEm: timestamp("contatadoEm").defaultNow().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type CrmContato = typeof crmContatos.$inferSelect;
export type InsertCrmContato = typeof crmContatos.$inferInsert;

// ─── Overrides manuais de status de cliente ───────────────────────────────────
export const clienteOverrides = pgTable("cliente_overrides", {
  id: serial("id").primaryKey(),
  empresa: varchar("empresa", { length: 256 }).notNull().unique(),
  empresaOriginal: varchar("empresaOriginal", { length: 256 }).notNull(),
  status: clienteOverrideStatusEnum("status").notNull().default("recorrente"),
  motivo: text("motivo"),
  criadoPor: varchar("criadoPor", { length: 128 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type ClienteOverride = typeof clienteOverrides.$inferSelect;
export type InsertClienteOverride = typeof clienteOverrides.$inferInsert;

// ─── Custo de Marketing por mês ───────────────────────────────────────────────
// investimentoAquisicao/investimentoReativacao/investimento são nullable (sem
// default) de propósito: null = "mês não preenchido", "0.00" = "preenchido
// como zero explicitamente". Antes desta migração o schema forçava default
// "0", tornando as duas situações indistinguíveis — ver relatório de
// Marketing (MarketingFinanceiro.tsx) e shared/marketing-financeiro.ts.
// Linhas gravadas antes da migração com "0.00" continuam ambíguas (o dado de
// "nunca preenchido" não existia antes) — não há como recuperar isso
// retroativamente, só documentar a limitação na UI.
export const custoMarketing = pgTable("custo_marketing", {
  id: serial("id").primaryKey(),
  mes: integer("mes").notNull(),
  ano: integer("ano").notNull(),
  investimentoAquisicao: decimal("investimento_aquisicao", { precision: 14, scale: 2 }),
  investimentoReativacao: decimal("investimento_reativacao", { precision: 14, scale: 2 }),
  // Soma de investimentoAquisicao + investimentoReativacao, mantida por compatibilidade com consumidores existentes.
  // null somente se os dois componentes forem null.
  investimento: decimal("investimento", { precision: 14, scale: 2 }),
  observacao: text("observacao"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type CustoMarketing = typeof custoMarketing.$inferSelect;
export type InsertCustoMarketing = typeof custoMarketing.$inferInsert;

// ─── Auditoria de Custo de Marketing ───────────────────────────────────────
// Criada em 09/09/2026 depois de investigação de dados de investimento
// (Jan-Jul/2026) que sumiram sem rastro — sem essa tabela não havia como
// saber quem/quando alterou ou apagou um valor. Ver upsertCustoMarketing.
export const auditoriaCustoMarketing = pgTable("auditoria_custo_marketing", {
  id: serial("id").primaryKey(),
  custoMarketingId: integer("custoMarketingId"),
  mes: integer("mes").notNull(),
  ano: integer("ano").notNull(),
  acao: auditoriaAcaoEnum("acao").notNull(),
  usuarioId: text("usuarioId"),
  usuarioNome: varchar("usuarioNome", { length: 128 }),
  usuarioRole: varchar("usuarioRole", { length: 32 }),
  valoresAnteriores: text("valoresAnteriores"), // JSON: snapshot antes da alteração (null em CRIACAO)
  valoresNovos: text("valoresNovos"), // JSON: snapshot depois da alteração (null em EXCLUSAO)
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type AuditoriaCustoMarketing = typeof auditoriaCustoMarketing.$inferSelect;
export type InsertAuditoriaCustoMarketing = typeof auditoriaCustoMarketing.$inferInsert;

// ─── Lançamentos detalhados de Marketing (linhas do relatório de contas a pagar) ──
export const custoMarketingItens = pgTable("custo_marketing_itens", {
  id: serial("id").primaryKey(),
  mes: integer("mes").notNull(),
  ano: integer("ano").notNull(),
  categoria: varchar("categoria", { length: 32 }).notNull().default("aquisicao"), // "aquisicao" | "reativacao"
  fornecedor: varchar("fornecedor", { length: 256 }).notNull(),
  tipo: varchar("tipo", { length: 128 }),
  despesa: varchar("despesa", { length: 256 }),
  descricao: text("descricao"),
  valor: decimal("valor", { precision: 14, scale: 2 }).notNull(),
  dataVencimento: timestamp("dataVencimento"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type CustoMarketingItem = typeof custoMarketingItens.$inferSelect;
export type InsertCustoMarketingItem = typeof custoMarketingItens.$inferInsert;

// ─── Configuração do relatório de Marketing (metas, semáforos, parâmetros) ────
// Linha única (sempre id=1 na prática — getMarketingConfig busca a mais
// recente e usa defaults em código se a tabela estiver vazia, mesmo padrão de
// crm.getFaixaEtiquetas/FAIXA_DEFAULTS). Os defaults abaixo são idênticos ao
// comportamento hardcoded que o relatório tinha antes desta config existir
// (6 meses de inatividade, 51% de margem estimada, sem janela de atribuição)
// — isso garante que os números não mudam até o usuário salvar uma alteração.
export const marketingConfig = pgTable("marketing_config", {
  id: serial("id").primaryKey(),
  // Meses de calendário sem compra para o cliente contar como "reativado" ao
  // comprar de novo. Independente de MESES_INATIVIDADE_PARA_NOVO
  // (performanceComercial.ts) — de propósito: mudar este valor não pode
  // afetar Performance Comercial/Inteligência de Clientes/snapshots já
  // auditados, só o relatório de Marketing. Ver server/services/marketingFinanceiroClientes.ts.
  mesesInatividadeReativacao: integer("mesesInatividadeReativacao").notNull().default(6),
  // Usado só como fallback quando o pedido não tem historico_os.contribuicaoReais
  // preenchido — o método primário de margem é o valor real por pedido.
  percentualMargemFallback: decimal("percentualMargemFallback", { precision: 5, scale: 2 }).notNull().default("51.00"),
  cacMaximo: decimal("cacMaximo", { precision: 14, scale: 2 }),
  custoReativacaoMaximo: decimal("custoReativacaoMaximo", { precision: 14, scale: 2 }),
  roiMinimoPct: decimal("roiMinimoPct", { precision: 7, scale: 2 }),
  ticketMedioMinimo: decimal("ticketMedioMinimo", { precision: 14, scale: 2 }),
  metaClientesNovosMes: integer("metaClientesNovosMes"),
  metaClientesReativadosMes: integer("metaClientesReativadosMes"),
  aumentoMaximoCacMensalPct: decimal("aumentoMaximoCacMensalPct", { precision: 7, scale: 2 }),
  // 0 = sem janela (atribui todo o faturamento do mês calendário ao grupo do
  // cliente naquele mês — comportamento atual/padrão). 30/60/90 = atribui só
  // o faturamento do cliente dentro de N dias da data em que ele virou
  // novo/reativado.
  janelaAtribuicaoDias: integer("janelaAtribuicaoDias").notNull().default(0),
  // ── Campos da aba "Resultado Geral e Ponto de Equilíbrio" ──
  // Direcionador usado para ratear custo fixo em análises gerenciais por
  // pedido/vendedor (nunca na ponte de resultado consolidada, que sempre usa
  // financeiro_mensal.despesasFixas real). Valores válidos: "pedidos" |
  // "faturamento" | "custo_direto" | "rateio_erp" | "personalizado".
  // "rateio_erp" reaproveita historico_os.custoFixo (já calculado pelo MubiSys).
  direcionadorRateio: varchar("direcionadorRateio", { length: 32 }).notNull().default("faturamento"),
  // Documenta a suposição de que despesasFixas/despesasFinanceiras de
  // financeiro_mensal NÃO incluem o investimento de custo_marketing (fontes
  // diferentes) — se marcado true, o investimento de marketing não é
  // subtraído de novo como linha própria na ponte de resultado, para não
  // contar 2x.
  custosFinanceirosIncluemMarketing: boolean("custosFinanceirosIncluemMarketing").notNull().default(false),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type MarketingConfig = typeof marketingConfig.$inferSelect;
export type InsertMarketingConfig = typeof marketingConfig.$inferInsert;

// ─── Auditoria de Configuração de Marketing ──────────────────────────────────
// Mesmo padrão/motivo de auditoriaCustoMarketing acima — registrar quem/quando
// alterou metas e parâmetros que mudam os números do relatório inteiro.
export const marketingConfigAuditoria = pgTable("marketing_config_auditoria", {
  id: serial("id").primaryKey(),
  acao: auditoriaAcaoEnum("acao").notNull(),
  usuarioId: text("usuarioId"),
  usuarioNome: varchar("usuarioNome", { length: 128 }),
  usuarioRole: varchar("usuarioRole", { length: 32 }),
  valoresAnteriores: text("valoresAnteriores"), // JSON: snapshot antes da alteração (null em CRIACAO)
  valoresNovos: text("valoresNovos"), // JSON: snapshot depois da alteração (null em EXCLUSAO)
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type MarketingConfigAuditoria = typeof marketingConfigAuditoria.$inferSelect;
export type InsertMarketingConfigAuditoria = typeof marketingConfigAuditoria.$inferInsert;

// ─── Custos Fixos Mensais ─────────────────────────────────────────────────────
export const custosFixos = pgTable("custos_fixos", {
  id: serial("id").primaryKey(),
  plano: varchar("plano", { length: 256 }).notNull(),
  categoria: varchar("categoria", { length: 128 }).notNull(),
  grupoCategoria: varchar("grupoCategoria", { length: 64 }).notNull(),
  fornecedor: varchar("fornecedor", { length: 256 }).notNull(),
  tipo: varchar("tipo", { length: 64 }).notNull(),
  valor: decimal("valor", { precision: 14, scale: 2 }).notNull().default("0"),
  vencimento: integer("vencimento"),
  observacao: text("observacao"),
  ativo: boolean("ativo").notNull().default(true),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type CustoFixo = typeof custosFixos.$inferSelect;
export type InsertCustoFixo = typeof custosFixos.$inferInsert;

// ─── Dívidas e Parcelamentos ──────────────────────────────────────────────────
export const dividasParcelamentos = pgTable("dividas_parcelamentos", {
  id: serial("id").primaryKey(),
  plano: varchar("plano", { length: 256 }).notNull(),
  categoria: varchar("categoria", { length: 128 }).notNull(),
  fornecedor: varchar("fornecedor", { length: 256 }).notNull(),
  janValor: decimal("jan_valor", { precision: 14, scale: 2 }),
  fevValor: decimal("fev_valor", { precision: 14, scale: 2 }),
  marValor: decimal("mar_valor", { precision: 14, scale: 2 }),
  abrValor: decimal("abr_valor", { precision: 14, scale: 2 }),
  maiValor: decimal("mai_valor", { precision: 14, scale: 2 }),
  junValor: decimal("jun_valor", { precision: 14, scale: 2 }),
  julValor: decimal("jul_valor", { precision: 14, scale: 2 }),
  agoValor: decimal("ago_valor", { precision: 14, scale: 2 }),
  setValor: decimal("set_valor", { precision: 14, scale: 2 }),
  outValor: decimal("out_valor", { precision: 14, scale: 2 }),
  novValor: decimal("nov_valor", { precision: 14, scale: 2 }),
  dezValor: decimal("dez_valor", { precision: 14, scale: 2 }),
  media: decimal("media", { precision: 14, scale: 2 }),
  observacao: text("observacao"),
  ativo: boolean("ativo").notNull().default(true),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type DividaParcelamento = typeof dividasParcelamentos.$inferSelect;
export type InsertDividaParcelamento = typeof dividasParcelamentos.$inferInsert;

// ─── DRE Mensal (dados de fechamento financeiro) ──────────────────────────────
export const dreMensal = pgTable("dre_mensal", {
  id: serial("id").primaryKey(),
  ano: integer("ano").notNull(),
  mes: integer("mes").notNull(),
  receitaOperacionalBruta: decimal("receita_operacional_bruta", { precision: 14, scale: 2 }),
  receitaFinanceira: decimal("receita_financeira", { precision: 14, scale: 2 }),
  receitaNaoOperacional: decimal("receita_nao_operacional", { precision: 14, scale: 2 }),
  totalEntradas: decimal("total_entradas", { precision: 14, scale: 2 }),
  impostosVendas: decimal("impostos_vendas", { precision: 14, scale: 2 }),
  despesaVariavel: decimal("despesa_variavel", { precision: 14, scale: 2 }),
  despesaOperacional: decimal("despesa_operacional", { precision: 14, scale: 2 }),
  materiaPrima: decimal("materia_prima", { precision: 14, scale: 2 }),
  gastosGeraisFabricacao: decimal("gastos_gerais_fabricacao", { precision: 14, scale: 2 }),
  despesasPessoal: decimal("despesas_pessoal", { precision: 14, scale: 2 }),
  despesasFixas: decimal("despesas_fixas", { precision: 14, scale: 2 }),
  despesasFinanceiras: decimal("despesas_financeiras", { precision: 14, scale: 2 }),
  despesasNaoOperacionais: decimal("despesas_nao_operacionais", { precision: 14, scale: 2 }),
  totalSaidas: decimal("total_saidas", { precision: 14, scale: 2 }),
  receitaBrutaOperacional: decimal("receita_bruta_operacional", { precision: 14, scale: 2 }),
  lucroBruto: decimal("lucro_bruto", { precision: 14, scale: 2 }),
  lucroOperacional: decimal("lucro_operacional", { precision: 14, scale: 2 }),
  lucroLiquido: decimal("lucro_liquido", { precision: 14, scale: 2 }),
  valorPedidos: decimal("valor_pedidos", { precision: 14, scale: 2 }),
  resultadoEfetivo: decimal("resultado_efetivo", { precision: 14, scale: 2 }),
  margemResultadoEfetivo: decimal("margem_resultado_efetivo", { precision: 8, scale: 4 }),
  percMateriaPrima: decimal("perc_materia_prima", { precision: 8, scale: 4 }),
  percFixoRateado: decimal("perc_fixo_rateado", { precision: 8, scale: 4 }),
  percTributos: decimal("perc_tributos", { precision: 8, scale: 4 }),
  percComissaoInterna: decimal("perc_comissao_interna", { precision: 8, scale: 4 }),
  percDescontos: decimal("perc_descontos", { precision: 8, scale: 4 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type DreMensal = typeof dreMensal.$inferSelect;
export type InsertDreMensal = typeof dreMensal.$inferInsert;

// Scripts de vendas por faixa do CRM
export const crmScripts = pgTable("crm_scripts", {
  id: serial("id").primaryKey(),
  faixa: integer("faixa").notNull(),
  ordem: integer("ordem").notNull().default(0),
  titulo: varchar("titulo", { length: 128 }),
  conteudo: text("conteudo").notNull(), // mediumtext → text
  conteudo_voz: text("conteudo_voz"), // mediumtext → text
  ativo: boolean("ativo").notNull().default(true),
  copia_count: integer("copia_count").notNull().default(0),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type CrmScript = typeof crmScripts.$inferSelect;
export type InsertCrmScript = typeof crmScripts.$inferInsert;

// ─── Inteligência de Clientes (recompra) — fila de ações ─────────────────────
// Substitui o antigo cache/congelamento por período (removido: o cálculo passou
// a ser feito direto sobre historico_os, local e rápido, sem depender da API
// MubiSys ao vivo — não precisa mais "congelar" para evitar recálculo lento).
// Fila de ações sugeridas (recompra, atraso, margem baixa) — gerada por regra
// determinística a partir de historico_os, persistida para permitir atribuir,
// concluir, adiar ou descartar sem recriar a mesma ação a cada carregamento.
export const inteligenciaAcoesClientes = pgTable("inteligencia_acoes_clientes", {
  id: serial("id").primaryKey(),
  tipo: inteligenciaAcaoTipoEnum("tipo").notNull(),
  empresaKey: varchar("empresa_key", { length: 256 }).notNull(), // normalizeEmpresaKey(empresa) — chave de idempotência
  empresa: varchar("empresa", { length: 256 }).notNull(), // nome de exibição (grafia mais recente observada)
  vendedor: varchar("vendedor", { length: 128 }), // vendedor da compra mais recente do cliente — para filtrar a fila por responsável
  titulo: varchar("titulo", { length: 256 }).notNull(),
  motivo: text("motivo").notNull(),
  evidenciaJson: text("evidencia_json").notNull(), // fatos que sustentam a ação (datas, valores, cálculo)
  prioridade: integer("prioridade").notNull().default(0), // 0-100, prioridade operacional (não é probabilidade de compra)
  prioridadeFatoresJson: text("prioridade_fatores_json"), // componentes/pesos que formaram a prioridade
  status: inteligenciaAcaoStatusEnum("status").notNull().default("pendente"),
  responsavel: varchar("responsavel", { length: 128 }),
  proximoPasso: text("proximo_passo"),
  prazo: date("prazo"),
  resultado: inteligenciaAcaoResultadoEnum("resultado"),
  resultadoObservacao: text("resultado_observacao"),
  versaoRegra: varchar("versao_regra", { length: 16 }).notNull().default("v1"),
  dataAnalise: timestamp("data_analise").defaultNow().notNull(), // quando a evidência foi calculada
  resolvidoEm: timestamp("resolvido_em"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
}, (t) => ({
  tipoEmpresaUnique: uniqueIndex("inteligencia_acoes_tipo_empresa_unique").on(t.tipo, t.empresaKey),
  statusIdx: index("inteligencia_acoes_status_idx").on(t.status),
}));
export type InteligenciaAcaoCliente = typeof inteligenciaAcoesClientes.$inferSelect;
export type InsertInteligenciaAcaoCliente = typeof inteligenciaAcoesClientes.$inferInsert;

// ─── Inteligência de Clientes — acesso ao painel e confirmação de contato ────
// Pedido do gestor (13/09/2026): saber se os vendedores estão de fato usando a
// tela "Clientes" da Inteligência de Clientes, e permitir que cada vendedor
// confirme (com observação livre) que entrou em contato com um cliente listado.
// Tabelas dedicadas em vez de reaproveitar crm_atividade_log/crm_contatos
// porque aquelas são específicas do módulo CRM de propostas (aderência de
// rotina manhã/tarde, contato por orçamento) — misturar mudaria a semântica
// dos cálculos de auditoria já existentes ali.
export const inteligenciaClientesAcessos = pgTable("inteligencia_clientes_acessos", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(), // user.id (Better Auth)
  userName: varchar("user_name", { length: 128 }).notNull(),
  acessadoEm: timestamp("acessado_em").defaultNow().notNull(),
}, (t) => ({
  userIdx: index("inteligencia_clientes_acessos_user_idx").on(t.userId, t.acessadoEm),
}));
export type InteligenciaClientesAcesso = typeof inteligenciaClientesAcessos.$inferSelect;
export type InsertInteligenciaClientesAcesso = typeof inteligenciaClientesAcessos.$inferInsert;

export const inteligenciaClientesContatos = pgTable("inteligencia_clientes_contatos", {
  id: serial("id").primaryKey(),
  empresaKey: varchar("empresa_key", { length: 256 }).notNull(),
  empresa: varchar("empresa", { length: 256 }).notNull(),
  userId: text("user_id").notNull(), // user.id (Better Auth)
  vendedor: varchar("vendedor", { length: 128 }).notNull(), // nome de exibição no momento do registro
  observacao: text("observacao"),
  contatadoEm: timestamp("contatado_em").defaultNow().notNull(),
}, (t) => ({
  empresaIdx: index("inteligencia_clientes_contatos_empresa_idx").on(t.empresaKey, t.contatadoEm),
}));
export type InteligenciaClientesContato = typeof inteligenciaClientesContatos.$inferSelect;
export type InsertInteligenciaClientesContato = typeof inteligenciaClientesContatos.$inferInsert;

// ─── Retenção de Clientes Novos — 4 mensagens em 6 meses ─────────────────────
// Ver server/services/retencaoClientesNovos.ts. Clientes com só 1 compra
// válida em todo o histórico (historico_os) entram numa régua de 4 marcos
// (16 dias úteis, 30, 90 e 180 dias corridos desde a 1ª compra). Uma linha por
// (cliente, estágio) — idempotente, sincronizada a cada carregamento da tela,
// igual ao padrão já usado em inteligencia_acoes_clientes.
export const retencaoDisparos = pgTable("retencao_disparos", {
  id: serial("id").primaryKey(),
  empresaKey: varchar("empresa_key", { length: 256 }).notNull(),
  empresa: varchar("empresa", { length: 256 }).notNull(),
  osNumero: varchar("os_numero", { length: 32 }), // da 1ª compra — usado para buscar contato ao vivo
  vendedor: varchar("vendedor", { length: 128 }),
  valorPrimeiraCompra: decimal("valor_primeira_compra", { precision: 14, scale: 2 }),
  dataPrimeiraCompra: date("data_primeira_compra").notNull(),
  estagio: retencaoJornadaEstagioEnum("estagio").notNull(),
  dataAgendada: date("data_agendada").notNull(),
  status: retencaoDisparoStatusEnum("status").notNull().default("pendente"),
  // Campanha (lote de disparo em massa) à qual este marco foi atribuído quando
  // disparado — null enquanto pendente/descartado. Ver retencao_campanhas.
  campanhaId: integer("campanha_id"),
  disparadoEm: timestamp("disparado_em"),
  disparadoPor: varchar("disparado_por", { length: 128 }),
  observacao: text("observacao"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
}, (t) => ({
  empresaEstagioUnique: uniqueIndex("retencao_disparos_empresa_estagio_unique").on(t.empresaKey, t.estagio),
  dataAgendadaIdx: index("retencao_disparos_data_agendada_idx").on(t.dataAgendada),
  statusIdx: index("retencao_disparos_status_idx").on(t.status),
  campanhaIdx: index("retencao_disparos_campanha_idx").on(t.campanhaId),
}));
export type RetencaoDisparo = typeof retencaoDisparos.$inferSelect;
export type InsertRetencaoDisparo = typeof retencaoDisparos.$inferInsert;

// Uma campanha = um disparo em massa de todos os clientes pendentes de um
// mesmo estágio, feito de uma vez (pedido do usuário 24/09/2026: "quem vai me
// sugerir os contatos da campanha 1, 2, 3... é você" — o sistema numera
// automaticamente por estágio e registra o histórico de quando cada lote foi
// enviado, sem precisar que o usuário monte a lista manualmente).
export const retencaoCampanhas = pgTable("retencao_campanhas", {
  id: serial("id").primaryKey(),
  estagio: retencaoJornadaEstagioEnum("estagio").notNull(),
  numero: integer("numero").notNull(), // sequencial por estágio (1, 2, 3... dentro do mesmo estágio)
  quantidadeClientes: integer("quantidade_clientes").notNull(),
  disparadaEm: timestamp("disparada_em").defaultNow().notNull(),
  disparadoPor: varchar("disparado_por", { length: 128 }),
}, (t) => ({
  estagioNumeroUnique: uniqueIndex("retencao_campanhas_estagio_numero_unique").on(t.estagio, t.numero),
}));
export type RetencaoCampanha = typeof retencaoCampanhas.$inferSelect;
export type InsertRetencaoCampanha = typeof retencaoCampanhas.$inferInsert;

// Cache do contato-pessoa (nome + celular) buscado ao vivo na API MubiSys por
// OS — historico_os não guarda nome de contato, só telefone (e só a partir de
// 21/09/2026). Evita rebuscar na API a cada carregamento da tela.
export const retencaoContatoCache = pgTable("retencao_contato_cache", {
  id: serial("id").primaryKey(),
  empresaKey: varchar("empresa_key", { length: 256 }).notNull().unique(),
  osNumero: varchar("os_numero", { length: 32 }),
  contato: varchar("contato", { length: 128 }),
  telefone: varchar("telefone", { length: 32 }),
  whatsappLink: varchar("whatsapp_link", { length: 64 }),
  atualizadoEm: timestamp("atualizado_em").defaultNow().notNull(),
});
export type RetencaoContatoCache = typeof retencaoContatoCache.$inferSelect;
export type InsertRetencaoContatoCache = typeof retencaoContatoCache.$inferInsert;

// Scripts de mensagem sugeridos por estágio da jornada — mesmo padrão de
// crm_scripts (faixas do funil do CRM), trocando "faixa" por "estagio".
export const retencaoScripts = pgTable("retencao_scripts", {
  id: serial("id").primaryKey(),
  estagio: retencaoJornadaEstagioEnum("estagio").notNull(),
  ordem: integer("ordem").notNull().default(0),
  titulo: varchar("titulo", { length: 128 }),
  conteudo: text("conteudo").notNull(),
  conteudoVoz: text("conteudo_voz"),
  ativo: boolean("ativo").notNull().default(true),
  copiaCount: integer("copia_count").notNull().default(0),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type RetencaoScript = typeof retencaoScripts.$inferSelect;
export type InsertRetencaoScript = typeof retencaoScripts.$inferInsert;

// ─── Qualificação de leads B2B por CNPJ ──────────────────────────────────────
// Ver docs/inteligencia-mercado-leads-cnpj.md — fonte de dados OpenCNPJ,
// regra de rejeição e matriz de score em server/services/qualificacaoLeadCnpj.ts.
export const leadsCnpjQualificados = pgTable("leads_cnpj_qualificados", {
  id: serial("id").primaryKey(),
  cnpj: varchar("cnpj", { length: 14 }).notNull().unique(), // sem máscara
  razaoSocial: varchar("razao_social", { length: 256 }).notNull(),
  nomeFantasia: varchar("nome_fantasia", { length: 256 }),
  uf: varchar("uf", { length: 2 }),
  municipio: varchar("municipio", { length: 128 }),
  cnaePrincipal: varchar("cnae_principal", { length: 16 }),
  situacaoCadastral: varchar("situacao_cadastral", { length: 32 }),
  porte: varchar("porte", { length: 40 }),
  capitalSocial: decimal("capital_social", { precision: 16, scale: 2 }),
  dataInicioAtividade: varchar("data_inicio_atividade", { length: 32 }),
  aprovado: boolean("aprovado").notNull().default(false),
  score: scoreLeadCnpjEnum("score"), // null quando rejeitado automaticamente
  motivoRejeicao: text("motivo_rejeicao"),
  cnaesRelevantesJson: text("cnaes_relevantes_json"), // CNAEs que bateram na lista-alvo
  fatoresScoreJson: text("fatores_score_json"),
  qsaJson: text("qsa_json"),
  dadosJson: text("dados_json").notNull(), // resposta bruta da OpenCNPJ, para auditoria
  resumoIa: text("resumo_ia"), // texto gerado pelo prompt v1 (potencial/argumento/quem abordar) — null se rejeitado ou IA indisponível
  versaoPromptIa: varchar("versao_prompt_ia", { length: 16 }),
  versaoRegra: varchar("versao_regra", { length: 16 }).notNull().default("v1"),
  consultadoPor: varchar("consultado_por", { length: 128 }),
  consultadoEm: timestamp("consultado_em").defaultNow().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type LeadCnpjQualificado = typeof leadsCnpjQualificados.$inferSelect;
export type InsertLeadCnpjQualificado = typeof leadsCnpjQualificados.$inferInsert;

// ─── Perfil de clientes por CNPJ (Inteligência de Clientes) ──────────────────
// Enriquecimento do cadastro de clientes (historico_os.empresa, texto livre,
// sem CNPJ) via OpenCNPJ. historico_os NÃO tem CNPJ — a origem "erp_os_cache"
// cobre só ~130 de ~1.365 clientes distintos (cache de outra funcionalidade,
// cotação de frete); o restante depende de vínculo manual, um cliente de cada
// vez. Por isso todo relatório agregado precisa mostrar cobertura (mapeados/
// total), nunca ser lido como um retrato de 100% da carteira.
export const origemVinculoCnpjEnum = pgEnum("origem_vinculo_cnpj", ["erp_os_cache", "manual", "mubisys"]);

export const clientesPerfilCnpj = pgTable("clientes_perfil_cnpj", {
  id: serial("id").primaryKey(),
  empresaKey: varchar("empresa_key", { length: 256 }).notNull().unique(), // normalizeEmpresaKey(empresa) de historico_os
  empresaExibicao: varchar("empresa_exibicao", { length: 256 }).notNull(),
  cnpj: varchar("cnpj", { length: 14 }).notNull(),
  razaoSocial: varchar("razao_social", { length: 256 }),
  situacaoCadastral: varchar("situacao_cadastral", { length: 32 }),
  dataInicioAtividade: varchar("data_inicio_atividade", { length: 32 }),
  idadeAnos: decimal("idade_anos", { precision: 5, scale: 1 }),
  porte: varchar("porte", { length: 40 }),
  naturezaJuridica: varchar("natureza_juridica", { length: 128 }),
  qtdSocios: integer("qtd_socios"),
  capitalSocial: decimal("capital_social", { precision: 16, scale: 2 }),
  uf: varchar("uf", { length: 2 }),
  municipio: varchar("municipio", { length: 128 }),
  cnaePrincipal: varchar("cnae_principal", { length: 16 }),
  dadosJson: text("dados_json").notNull(), // resposta bruta da OpenCNPJ
  origem: origemVinculoCnpjEnum("origem").notNull(),
  vinculadoPor: varchar("vinculado_por", { length: 128 }),
  vinculadoEm: timestamp("vinculado_em").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type ClientePerfilCnpj = typeof clientesPerfilCnpj.$inferSelect;
export type InsertClientePerfilCnpj = typeof clientesPerfilCnpj.$inferInsert;

// ─── Perfil de Clientes por CNPJ — candidatos descartados ────────────────────
// Descoberto em 13/09/2026: rodando o backfill completo em produção, 931 dos
// 1.077 candidatos eram pessoa física e 78 não tinham documento no ERP — como
// nenhum dos dois nunca era gravado em clientesPerfilCnpj, TODO enriquecimento
// futuro (botão manual, script de backfill, cron sincronizarPerfilCnpj)
// reconsultava a mesma OS e a mesma pessoa física pra sempre, desperdiçando o
// orçamento de tempo/chamadas do cron inteiro em candidatos que nunca vão
// resolver. Esta tabela registra esse resultado permanente, separada de
// clientesPerfilCnpj (que exige cnpj/dadosJson preenchidos e alimenta a
// cobertura mostrada no painel) para não contaminar as estatísticas de
// "clientes vinculados" com quem não tem CNPJ nenhum.
export const motivoDescarteCnpjEnum = pgEnum("motivo_descarte_cnpj", ["pessoa_fisica", "sem_documento", "cnpj_nao_encontrado"]);

export const clientesPerfilCnpjDescartados = pgTable("clientes_perfil_cnpj_descartados", {
  id: serial("id").primaryKey(),
  empresaKey: varchar("empresa_key", { length: 256 }).notNull().unique(),
  empresaExibicao: varchar("empresa_exibicao", { length: 256 }).notNull(),
  motivo: motivoDescarteCnpjEnum("motivo").notNull(),
  descartadoEm: timestamp("descartado_em").defaultNow().notNull(),
});
export type ClientePerfilCnpjDescartado = typeof clientesPerfilCnpjDescartados.$inferSelect;

// ─── Radar de Mercado (sinais externos) ──────────────────────────────────────
// Ver docs/radar-mercado.md. Configuração definida com o usuário em 2026-09:
// regiões Centro-Oeste/Sudeste/Sul, segmentos gráficas e comunicação visual.
// Busca real via Google Custom Search (server/integrations/google-search-client.ts)
// — sem GOOGLE_SEARCH_API_KEY/GOOGLE_SEARCH_CX configuradas, a config fica
// pronta mas a busca automática não roda (nunca inventa sinal sem fonte).
export const radarMercadoConfig = pgTable("radar_mercado_config", {
  id: serial("id").primaryKey(), // single-row: sempre id=1
  regioesJson: text("regioes_json").notNull(), // array de UF, ex: ["MS","MT","GO","DF","SP",...]
  segmentosAlvoJson: text("segmentos_alvo_json").notNull(), // ex: ["Gráficas","Comunicação visual"]
  concorrentesConhecidosJson: text("concorrentes_conhecidos_json").notNull().default("[]"),
  termosBuscaJson: text("termos_busca_json").notNull(), // templates de busca, ex: "gráfica nova {cidade}"
  exclusoesJson: text("exclusoes_json").notNull().default("[]"), // termos/domínios a ignorar
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type RadarMercadoConfig = typeof radarMercadoConfig.$inferSelect;
export type InsertRadarMercadoConfig = typeof radarMercadoConfig.$inferInsert;

export const sinaisMercado = pgTable("sinais_mercado", {
  id: serial("id").primaryKey(),
  empresa: varchar("empresa", { length: 256 }),
  localizacaoTexto: varchar("localizacao_texto", { length: 256 }),
  uf: varchar("uf", { length: 2 }),
  municipio: varchar("municipio", { length: 128 }),
  tipoEvento: varchar("tipo_evento", { length: 64 }), // inauguração, reforma, expansão, edital, concorrente, outro
  evidenciaTrecho: text("evidencia_trecho").notNull(), // trecho/síntese da fonte, nunca a página inteira
  url: text("url").notNull(),
  urlHash: varchar("url_hash", { length: 64 }).notNull().unique(), // sha256(url) — deduplicação
  publicador: varchar("publicador", { length: 256 }),
  dataPublicacao: varchar("data_publicacao", { length: 32 }), // texto — nem toda fonte dá data ISO
  dataEvento: varchar("data_evento", { length: 32 }),
  dataColeta: timestamp("data_coleta").defaultNow().notNull(),
  nivelConfianca: nivelConfiancaSinalEnum("nivel_confianca").notNull().default("inferencia"),
  relacaoProdutos: text("relacao_produtos"), // por que isso interessa ao nosso catálogo — null se não avaliado
  proximoPasso: text("proximo_passo"),
  validadeAte: date("validade_ate"), // sinal deixa de ser considerado novo depois dessa data
  jaClienteEmpresaKey: varchar("ja_cliente_empresa_key", { length: 256 }), // vínculo com historico_os, se identificado
  status: statusSinalMercadoEnum("status").notNull().default("novo"),
  termoBuscaOrigem: varchar("termo_busca_origem", { length: 256 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
}, (t) => ({
  statusIdx: index("sinais_mercado_status_idx").on(t.status),
}));
export type SinalMercado = typeof sinaisMercado.$inferSelect;
export type InsertSinalMercado = typeof sinaisMercado.$inferInsert;

export const ledTipos = pgTable("led_tipos", {
  id: serial("id").primaryKey(),
  nome: varchar("nome", { length: 128 }).notNull(),
  descricao: text("descricao"),
  custoUnitario: decimal("custo_unitario", { precision: 10, scale: 4 }).notNull().default("0"),
  unidade: varchar("unidade", { length: 16 }).notNull().default("un"),
  ativo: varchar("ativo", { length: 4 }).notNull().default("sim"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type LedTipo = typeof ledTipos.$inferSelect;
export type InsertLedTipo = typeof ledTipos.$inferInsert;

// Textos apresentados na página 4 da Tabela de Preços (dimensionamento LED).
// As chaves identificam partes editáveis separadamente; valores numéricos
// seguem calculados pelo serviço de dimensionamento.
export const ledPowerSourceTexts = pgTable("led_power_source_texts", {
  key: varchar("key", { length: 200 }).primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
export type LedPowerSourceText = typeof ledPowerSourceTexts.$inferSelect;

export const custoLedLancamentos = pgTable("custo_led_lancamentos", {
  id: serial("id").primaryKey(),
  os: varchar("os", { length: 64 }).notNull(),
  ledTipoId: integer("led_tipo_id").notNull(),
  ledTipoEfetivoId: integer("led_tipo_efetivo_id"),
  qtdPrevista: decimal("qtd_prevista", { precision: 10, scale: 4 }).notNull().default("0"),
  qtdEfetiva: decimal("qtd_efetiva", { precision: 10, scale: 4 }),
  mes: integer("mes").notNull(),
  ano: integer("ano").notNull(),
  observacao: text("observacao"),
  vendedor: varchar("vendedor", { length: 128 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type CustoLedLancamento = typeof custoLedLancamentos.$inferSelect;
export type InsertCustoLedLancamento = typeof custoLedLancamentos.$inferInsert;

export const crmFaixaEtiquetas = pgTable("crm_faixa_etiquetas", {
  id: serial("id").primaryKey(),
  faixa: integer("faixa").notNull(),
  label: varchar("label", { length: 128 }).notNull(),
  diasInicio: integer("dias_inicio").notNull(),
  diasFim: integer("dias_fim").notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type CrmFaixaEtiqueta = typeof crmFaixaEtiquetas.$inferSelect;
export type InsertCrmFaixaEtiqueta = typeof crmFaixaEtiquetas.$inferInsert;

// Auditoria e congelamento de dados da Performance Comercial
export const performanceAuditada = pgTable("performance_auditada", {
  id: serial("id").primaryKey(),
  mes: integer("mes").notNull(),
  ano: integer("ano").notNull(),
  cotacoes: integer("cotacoes").notNull().default(0),
  osNormais: integer("os_normais").notNull().default(0),
  taxaConversao: decimal("taxa_conversao", { precision: 5, scale: 2 }).notNull().default("0"),
  faturamento: decimal("faturamento", { precision: 14, scale: 2 }).notNull().default("0"),
  valorOrcado: decimal("valor_orcado", { precision: 14, scale: 2 }).notNull().default("0"),
  clientesNovos: integer("clientes_novos").notNull().default(0),
  cotacoesNovos: integer("cotacoes_novos").notNull().default(0),
  taxaConvNovos: decimal("taxa_conv_novos", { precision: 5, scale: 2 }).notNull().default("0"),
  faturamentoNovos: decimal("faturamento_novos", { precision: 14, scale: 2 }).notNull().default("0"),
  statusValidacao: statusValidacaoEnum("status_validacao").notNull().default("pendente"),
  congelado: boolean("congelado").notNull().default(false),
  fonteExcel: varchar("fonte_excel", { length: 512 }),
  observacoes: text("observacoes"),
  auditadoPor: varchar("auditado_por", { length: 128 }).notNull().default("sistema"),
  dataAuditoria: timestamp("data_auditoria").defaultNow().notNull(),
  dataCongelamento: timestamp("data_congelamento"),
  listaClientesNovos: text("lista_clientes_novos"), // mediumtext → text
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
}, (t) => ({
  mesAnoIdx: index("performance_auditada_mes_ano_idx").on(t.mes, t.ano),
}));
export type PerformanceAuditada = typeof performanceAuditada.$inferSelect;
export type InsertPerformanceAuditada = typeof performanceAuditada.$inferInsert;

// Controle de contato com clientes novos
export const clienteNovosContato = pgTable("cliente_novos_contato", {
  id: serial("id").primaryKey(),
  empresa: varchar("empresa", { length: 256 }).notNull(),
  mes: integer("mes").notNull(),
  ano: integer("ano").notNull(),
  contatado: boolean("contatado").notNull().default(false),
  dataContato: timestamp("data_contato"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type ClienteNovosContato = typeof clienteNovosContato.$inferSelect;
export type InsertClienteNovosContato = typeof clienteNovosContato.$inferInsert;

// ─── Follow-up de propostas de alto valor (Performance Comercial) ────────────
// Histórico de contatos feitos em propostas acima do valor de corte (padrão
// R$ 8.000): cada linha é UM contato registrado (não um checkbox), permitindo
// múltiplas tentativas de follow-up por proposta com motivo e usuário de cada uma.
export const performancePropostasFollowup = pgTable("performance_propostas_followup", {
  id: serial("id").primaryKey(),
  orcNumero: varchar("orcNumero", { length: 32 }).notNull(),
  empresa: varchar("empresa", { length: 256 }).notNull(),
  mes: integer("mes").notNull(),
  ano: integer("ano").notNull(),
  usuarioId: text("usuarioId"),
  usuarioNome: varchar("usuarioNome", { length: 128 }).notNull(),
  motivo: text("motivo").notNull(),
  contatadoEm: timestamp("contatadoEm").defaultNow().notNull(),
}, (t) => ({
  orcNumeroIdx: index("performance_propostas_followup_orc_idx").on(t.orcNumero),
  mesAnoIdx: index("performance_propostas_followup_mes_ano_idx").on(t.mes, t.ano),
}));
export type PerformancePropostaFollowup = typeof performancePropostasFollowup.$inferSelect;
export type InsertPerformancePropostaFollowup = typeof performancePropostasFollowup.$inferInsert;

// Caixinha "Contatado" das propostas de alto valor: marca rápida (sem motivo) de quais
// propostas já foram conversadas. Uma linha por orçamento — o número do orçamento no
// MubiSys é único, então orcNumero é a chave. Complementa o log de follow-ups acima
// (que registra cada tentativa com motivo), não o substitui.
export const performancePropostasContatado = pgTable("performance_propostas_contatado", {
  id: serial("id").primaryKey(),
  orcNumero: varchar("orcNumero", { length: 32 }).notNull().unique(),
  empresa: varchar("empresa", { length: 256 }).notNull(),
  mes: integer("mes").notNull(),
  ano: integer("ano").notNull(),
  contatado: boolean("contatado").notNull().default(false),
  usuarioId: text("usuarioId"),
  usuarioNome: varchar("usuarioNome", { length: 128 }),
  contatadoEm: timestamp("contatadoEm"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
}, (t) => ({
  mesAnoIdx: index("performance_propostas_contatado_mes_ano_idx").on(t.mes, t.ano),
}));
// Imagem que acompanha a mensagem padrão do botão de WhatsApp (ex.: relatório de propostas de
// alto valor): o usuário escolhe/troca pelo próprio painel. Uma linha por `chave`; sem linha, o
// front usa a imagem padrão empacotada em client/public/whatsapp. Guardada no banco (PNG em
// base64, já reduzida no navegador para caber em ~3 MB) para servir sem CDN externo — o
// navegador precisa do arquivo como Blob para copiá-lo para a área de transferência.
export const whatsappImagem = pgTable("whatsapp_imagem", {
  id: serial("id").primaryKey(),
  chave: varchar("chave", { length: 64 }).notNull().unique(),
  nomeArquivo: varchar("nomeArquivo", { length: 256 }).notNull(),
  base64: text("base64").notNull(), // PNG em base64, sem o prefixo "data:image/png;base64,"
  tamanhoBytes: integer("tamanhoBytes").notNull(),
  largura: integer("largura").notNull(),
  altura: integer("altura").notNull(),
  usuarioId: text("usuarioId"),
  usuarioNome: varchar("usuarioNome", { length: 128 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type WhatsappImagem = typeof whatsappImagem.$inferSelect;
export type InsertWhatsappImagem = typeof whatsappImagem.$inferInsert;

// Guia de Fornecedores (client/src/pages/GuiaFornecedores.tsx) — página PÚBLICA (sem login,
// ver exceção em client/src/App.tsx/AuthGate) que indica a consumidor final os clientes da
// Letreiros Express que compraram 2+ vezes nos últimos 12 meses e continuam ativos (última
// compra há no máximo 4 meses). A lista em si é sempre calculada ao vivo a partir de
// historico_os — esta tabela só conta os cliques no botão de WhatsApp, por fornecedor.
export const guiaFornecedoresCliques = pgTable("guia_fornecedores_cliques", {
  id: serial("id").primaryKey(),
  // Chave normalizada (normalizeEmpresaKey) do nome como aparece em historico_os.empresa —
  // não há id de cliente estável nessa tabela para referenciar.
  empresaChave: varchar("empresaChave", { length: 256 }).notNull().unique(),
  empresaNome: varchar("empresaNome", { length: 256 }).notNull(),
  cliques: integer("cliques").notNull().default(0),
  ultimoCliqueEm: timestamp("ultimoCliqueEm"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type GuiaFornecedoresClique = typeof guiaFornecedoresCliques.$inferSelect;
export type InsertGuiaFornecedoresClique = typeof guiaFornecedoresCliques.$inferInsert;

// Um evento por clique (granular, com a cidade/estado do fornecedor no momento) — permite
// filtrar por período (dia/mês) e montar o ranking de indicações por estado. Criada em
// 26/09/2026; guiaFornecedoresCliques continua sendo o acumulado desde o início (mais barato de
// ler na tela principal) e não é substituída — cliques anteriores a esta tabela não têm evento.
export const guiaFornecedoresCliqueEventos = pgTable("guia_fornecedores_clique_eventos", {
  id: serial("id").primaryKey(),
  empresaChave: varchar("empresaChave", { length: 256 }).notNull(),
  empresaNome: varchar("empresaNome", { length: 256 }).notNull(),
  cidade: varchar("cidade", { length: 128 }),
  estado: varchar("estado", { length: 2 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (t) => ({
  empresaIdx: index("guia_fornecedores_clique_eventos_empresa_idx").on(t.empresaChave),
  dataIdx: index("guia_fornecedores_clique_eventos_data_idx").on(t.createdAt),
}));
export type GuiaFornecedoresCliqueEvento = typeof guiaFornecedoresCliqueEventos.$inferSelect;

// Controle compartilhado do relatório mensal: estado do contato SDR e última evidência de WhatsApp.
export const guiaFornecedoresRelatorioStatus = pgTable("guia_fornecedores_relatorio_status", {
  id: serial("id").primaryKey(),
  empresaChave: varchar("empresa_chave", { length: 256 }).notNull(),
  mes: integer("mes").notNull(),
  ano: integer("ano").notNull(),
  mensagemEnviada: boolean("mensagem_enviada").notNull().default(false),
  mensagemEnviadaEm: timestamp("mensagem_enviada_em"),
  mensagemEnviadaPor: varchar("mensagem_enviada_por", { length: 128 }),
  telefoneValidado: varchar("telefone_validado", { length: 20 }),
  whatsappTelefoneValido: boolean("whatsapp_telefone_valido"),
  whatsappTemConta: boolean("whatsapp_tem_conta"),
  whatsappNumero: varchar("whatsapp_numero", { length: 20 }),
  whatsappFonte: varchar("whatsapp_fonte", { length: 24 }),
  whatsappDetalhe: varchar("whatsapp_detalhe", { length: 200 }),
  whatsappVerificadoEm: timestamp("whatsapp_verificado_em"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, t => ({
  mesEmpresaUq: uniqueIndex("guia_fornecedores_relatorio_status_mes_empresa_uq").on(t.ano, t.mes, t.empresaChave),
  telefoneIdx: index("guia_fornecedores_relatorio_status_telefone_idx").on(t.telefoneValidado),
}));
export type GuiaFornecedoresRelatorioStatus = typeof guiaFornecedoresRelatorioStatus.$inferSelect;

// Uma linha por carregamento da página pública do Guia de Fornecedores — visitanteId é um
// UUID gerado pelo navegador (localStorage, sem login/IP), só para diferenciar "quantas vezes
// a página abriu" (COUNT) de "quantas pessoas diferentes abriram" (COUNT DISTINCT visitanteId).
export const guiaFornecedoresVisitas = pgTable("guia_fornecedores_visitas", {
  id: serial("id").primaryKey(),
  visitanteId: varchar("visitanteId", { length: 64 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (t) => ({
  visitanteIdx: index("guia_fornecedores_visitas_visitante_idx").on(t.visitanteId),
  dataIdx: index("guia_fornecedores_visitas_data_idx").on(t.createdAt),
}));
export type GuiaFornecedoresVisita = typeof guiaFornecedoresVisitas.$inferSelect;

// Ajuste manual do Daniel sobre a lista calculada automaticamente (2+ compras válidas nos
// últimos 12 meses, sem sumir há 4+): "excluir" tira um fornecedor que qualificaria; "incluir"
// força um fornecedor que não qualificaria a aparecer (telefone/cidade/estado manuais, já que
// pode não ter OS recente pra tirar isso do historico_os). Mesmo espírito de `clienteOverrides`
// em performanceComercial.ts, mas tabela própria — motivo de negócio diferente.
export const guiaFornecedoresOverrideAcaoEnum = pgEnum("guia_fornecedores_override_acao", ["incluir", "excluir"]);
export const guiaFornecedoresOverrides = pgTable("guia_fornecedores_overrides", {
  id: serial("id").primaryKey(),
  empresaChave: varchar("empresaChave", { length: 256 }).notNull().unique(),
  empresaNome: varchar("empresaNome", { length: 256 }).notNull(),
  acao: guiaFornecedoresOverrideAcaoEnum("acao").notNull(),
  telefone: varchar("telefone", { length: 32 }),
  cidade: varchar("cidade", { length: 128 }),
  estado: varchar("estado", { length: 2 }),
  // Força o troféu de "mais procurada" para este fornecedor na cidade dele, ignorando a
  // contagem automática de pedidos — usado quando o Daniel sabe que o cálculo (baseado em
  // historico_os) não reflete a realidade (ex.: nome do fornecedor gravado com grafias
  // diferentes em O.S. diferentes, fragmentando a contagem). Só um por cidade faz sentido;
  // não há checagem de unicidade no banco — é responsabilidade de quem grava.
  destaqueForcado: boolean("destaqueForcado").notNull().default(false),
  usuarioId: text("usuarioId"),
  usuarioNome: varchar("usuarioNome", { length: 128 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type GuiaFornecedoresOverride = typeof guiaFornecedoresOverrides.$inferSelect;
export type InsertGuiaFornecedoresOverride = typeof guiaFornecedoresOverrides.$inferInsert;

// Configuração do Guia de Fornecedores — linha única (id sempre 1). Por ora só a mensagem do
// WhatsApp, editável pela aba interna sem precisar de deploy; dá pra crescer com mais campos
// (ex.: nome/telefone de contato do próprio Daniel) sem migration nova, já que é 1 linha.
export const guiaFornecedoresConfig = pgTable("guia_fornecedores_config", {
  id: integer("id").primaryKey().default(1),
  mensagemWhatsapp: text("mensagemWhatsapp").notNull(),
  // Template do relatório mensal que o Daniel copia/manda para cada fornecedor avisando quantas
  // indicações recebeu no mês — placeholders {{quantidade}} e {{mes}} substituídos na tela.
  // Nullable: linha antiga não tem esse campo até ele salvar pela primeira vez (cai no padrão).
  mensagemRelatorioMensal: text("mensagemRelatorioMensal"),
  usuarioNome: varchar("usuarioNome", { length: 128 }),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type GuiaFornecedoresConfig = typeof guiaFornecedoresConfig.$inferSelect;

// ─── Questionários de Fornecedores Parceiros ──────────────────────────────────
// Permite ao Daniel enviar um link público para o parceiro enriquecer o perfil:
// logo PNG, se atende cidades vizinhas, e os produtos que fabrica (letreiro,
// banner, adesivos, totens, placas, luminosos, PDV, envelopamento, etc.).
// Catálogo oficial de municípios brasileiros com coordenadas da sede municipal.
// Usado pelo Guia de Fornecedores para localizar bases e calcular distâncias.
export const municipiosBrasil = pgTable("municipios_brasil", {
  codigoIbge: varchar("codigo_ibge", { length: 7 }).primaryKey(),
  nome: varchar("nome", { length: 128 }).notNull(),
  uf: varchar("uf", { length: 2 }).notNull(),
  latitude: doublePrecision("latitude").notNull(),
  longitude: doublePrecision("longitude").notNull(),
}, (t) => ({
  nomeUfIdx: index("municipios_brasil_nome_uf_idx").on(t.uf, t.nome),
}));
export type MunicipioBrasil = typeof municipiosBrasil.$inferSelect;

export const guiaFornecedoresQuestionarioStatusEnum = pgEnum("guia_fornecedores_questionario_status", [
  "pendente",
  "enviado",
  "preenchido",
]);

export const guiaFornecedoresQuestionarios = pgTable("guia_fornecedores_questionarios", {
  id: serial("id").primaryKey(),
  empresaChave: varchar("empresa_chave", { length: 256 }).notNull().unique(),
  empresaNome: varchar("empresa_nome", { length: 256 }).notNull(),
  token: varchar("token", { length: 64 }).notNull().unique(),
  status: guiaFornecedoresQuestionarioStatusEnum("status").notNull().default("pendente"),
  logoUrl: text("logo_url"),
  atendeCidadesVizinhas: boolean("atende_cidades_vizinhas").notNull().default(false),
  raioAtendimentoKm: integer("raio_atendimento_km"),
  cidadesAtendidas: text("cidades_atendidas"),
  produtos: text("produtos"), // JSON array: ["letreiro", "adesivos", ...]
  outrosProdutos: text("outros_produtos"),
  telefoneContato: varchar("telefone_contato", { length: 32 }),
  whatsapp: varchar("whatsapp", { length: 32 }),
  instagram: varchar("instagram", { length: 128 }),
  site: varchar("site", { length: 256 }),
  descricao: text("descricao"),
  enviadoEm: timestamp("enviado_em"),
  preenchidoEm: timestamp("preenchido_em"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
}, (t) => ({
  tokenIdx: index("guia_fornecedores_questionarios_token_idx").on(t.token),
  statusIdx: index("guia_fornecedores_questionarios_status_idx").on(t.status),
}));
export type GuiaFornecedoresQuestionario = typeof guiaFornecedoresQuestionarios.$inferSelect;
export type InsertGuiaFornecedoresQuestionario = typeof guiaFornecedoresQuestionarios.$inferInsert;

// Biblioteca de mídias do CRM: o "arsenal" de imagens que a equipe copia e cola nas conversas
// de WhatsApp. Cada linha guarda a imagem inteira (PNG em base64, já reduzida no navegador) e uma
// miniatura pequena separada, para a listagem não precisar carregar as imagens inteiras — a
// imagem completa só é buscada na hora de copiar ou ampliar.
// Galerias (álbuns) da biblioteca de mídias: agrupam as imagens (ex.: Institucional, Produtos,
// Promoções). Apagar uma galeria NÃO apaga as imagens — elas voltam para "Sem galeria".
export const midiasGalerias = pgTable("midias_galerias", {
  id: serial("id").primaryKey(),
  nome: varchar("nome", { length: 60 }).notNull().unique(),
  ordem: integer("ordem").notNull().default(0),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type MidiaGaleria = typeof midiasGalerias.$inferSelect;

export const midiasBiblioteca = pgTable("midias_biblioteca", {
  id: serial("id").primaryKey(),
  titulo: varchar("titulo", { length: 160 }).notNull(),
  galeriaId: integer("galeriaId").references(() => midiasGalerias.id, { onDelete: "set null" }),
  // LEGADO: antes das galerias a organização era esta categoria em texto livre. A migration 0036
  // converteu cada categoria em uma galeria; a coluna fica sem uso (não foi apagada de propósito).
  categoria: varchar("categoria", { length: 64 }),
  nomeArquivo: varchar("nomeArquivo", { length: 256 }).notNull(),
  base64: text("base64").notNull(), // PNG em base64, sem o prefixo "data:image/png;base64,"
  miniatura: text("miniatura").notNull(), // data URL completo (JPEG/PNG) de até ~240px
  tamanhoBytes: integer("tamanhoBytes").notNull(),
  largura: integer("largura").notNull(),
  altura: integer("altura").notNull(),
  usos: integer("usos").notNull().default(0), // quantas vezes foi copiada
  usuarioId: text("usuarioId"),
  usuarioNome: varchar("usuarioNome", { length: 128 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
}, (t) => ({
  categoriaIdx: index("midias_biblioteca_categoria_idx").on(t.categoria),
  galeriaIdx: index("midias_biblioteca_galeria_idx").on(t.galeriaId),
}));
export type MidiaBiblioteca = typeof midiasBiblioteca.$inferSelect;
export type InsertMidiaBiblioteca = typeof midiasBiblioteca.$inferInsert;

export type PerformancePropostaContatado = typeof performancePropostasContatado.$inferSelect;
export type InsertPerformancePropostaContatado = typeof performancePropostasContatado.$inferInsert;

// Cache persistente de dados brutos da API MubiSys
export const mubisysApiCache = pgTable("mubisys_api_cache", {
  id: serial("id").primaryKey(),
  cacheKey: varchar("cache_key", { length: 64 }).notNull().unique(),
  mes: integer("mes").notNull(),
  ano: integer("ano").notNull(),
  osData: text("os_data"), // mediumtext → text
  orcData: text("orc_data"), // mediumtext → text
  fetchedAt: timestamp("fetched_at").defaultNow().notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type MubisysApiCache = typeof mubisysApiCache.$inferSelect;
export type InsertMubisysApiCache = typeof mubisysApiCache.$inferInsert;

// ─── Log de Atividade do CRM por Vendedor ─────────────────────────────────────
export const crmAtividadeLog = pgTable("crm_atividade_log", {
  id: serial("id").primaryKey(),
  vendedor: varchar("vendedor", { length: 128 }).notNull(),
  localUserId: text("local_user_id"), // user.id (Better Auth)
  acao: varchar("acao", { length: 64 }).notNull(),
  orcamentoId: varchar("orcamento_id", { length: 32 }),
  empresa: varchar("empresa", { length: 256 }),
  detalhe: varchar("detalhe", { length: 512 }),
  realizadaEm: timestamp("realizada_em").defaultNow().notNull(),
  turno: turnoEnum("turno").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type CrmAtividadeLog = typeof crmAtividadeLog.$inferSelect;
export type InsertCrmAtividadeLog = typeof crmAtividadeLog.$inferInsert;

// Primeira probabilidade entregue para cada proposta no CRM. O registro
// é imutável e permite comparar previsões com desfechos sincronizados depois.
export const crmProbabilidadePrevisoes = pgTable("crm_probabilidade_previsoes", {
  id: serial("id").primaryKey(),
  orcNumero: varchar("orc_numero", { length: 32 }).notNull(),
  mubisysOrcamentoId: varchar("mubisys_orcamento_id", { length: 32 }),
  dataProposta: timestamp("data_proposta"),
  exibidaEm: timestamp("exibida_em").defaultNow().notNull(),
  probabilidadePct: integer("probabilidade_pct").notNull(),
  modeloVersao: varchar("modelo_versao", { length: 64 }).notNull(),
  valorProposta: decimal("valor_proposta", { precision: 14, scale: 2 }).notNull().default("0"),
  faixaTicket: varchar("faixa_ticket", { length: 32 }).notNull(),
  faixaIdadeEmpresa: varchar("faixa_idade_empresa", { length: 40 }).notNull(),
  coorteCliente: varchar("coorte_cliente", { length: 40 }).notNull(),
  faixaRecenciaCompra: varchar("faixa_recencia_compra", { length: 32 }).notNull(),
  regiao: varchar("regiao", { length: 32 }).notNull().default("região desconhecida"),
  comprasUltimos12m: integer("compras_ultimos_12m").notNull().default(0),
  valorComprasUltimos12m: decimal("valor_compras_ultimos_12m", { precision: 14, scale: 2 }).notNull().default("0"),
  vendedor: varchar("vendedor", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  orcNumeroUnique: uniqueIndex("crm_probabilidade_previsoes_orc_numero_unique").on(table.orcNumero),
  mubisysOrcamentoIdIdx: index("crm_probabilidade_previsoes_mubisys_id_idx").on(table.mubisysOrcamentoId),
  exibidaEmIdx: index("crm_probabilidade_previsoes_exibida_em_idx").on(table.exibidaEm),
  vendedorExibidaEmIdx: index("crm_probabilidade_previsoes_vendedor_exibida_em_idx").on(table.vendedor, table.exibidaEm),
}));
export type CrmProbabilidadePrevisao = typeof crmProbabilidadePrevisoes.$inferSelect;
export type InsertCrmProbabilidadePrevisao = typeof crmProbabilidadePrevisoes.$inferInsert;

// Dados Financeiros Mensais (integração com relatórios financeiros)
export const financeirosMensais = pgTable("financeiros_mensais", {
  id: serial("id").primaryKey(),
  mes: integer("mes").notNull(),
  ano: integer("ano").notNull(),
  receitaBruta: decimal("receita_bruta", { precision: 14, scale: 2 }).notNull().default("0"),
  receitaOperacional: decimal("receita_operacional", { precision: 14, scale: 2 }).notNull().default("0"),
  receitaFinanceira: decimal("receita_financeira", { precision: 14, scale: 2 }).notNull().default("0"),
  despesasTotal: decimal("despesas_total", { precision: 14, scale: 2 }).notNull().default("0"),
  despesasFixas: decimal("despesas_fixas", { precision: 14, scale: 2 }).notNull().default("0"),
  despesasVariaveis: decimal("despesas_variaveis", { precision: 14, scale: 2 }).notNull().default("0"),
  despesasPessoal: decimal("despesas_pessoal", { precision: 14, scale: 2 }).notNull().default("0"),
  despesasFinanceiras: decimal("despesas_financeiras", { precision: 14, scale: 2 }).notNull().default("0"),
  despesasImpostos: decimal("despesas_impostos", { precision: 14, scale: 2 }).notNull().default("0"),
  lucroGruto: decimal("lucro_gruto", { precision: 14, scale: 2 }).notNull().default("0"),
  lucroOperacional: decimal("lucro_operacional", { precision: 14, scale: 2 }).notNull().default("0"),
  lucroLiquido: decimal("lucro_liquido", { precision: 14, scale: 2 }).notNull().default("0"),
  entradas: decimal("entradas", { precision: 14, scale: 2 }).notNull().default("0"),
  saidas: decimal("saidas", { precision: 14, scale: 2 }).notNull().default("0"),
  saldoMes: decimal("saldo_mes", { precision: 14, scale: 2 }).notNull().default("0"),
  fonte: varchar("fonte", { length: 64 }).default("manual"),
  fonteArquivo: varchar("fonte_arquivo", { length: 256 }),
  observacoes: text("observacoes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type FinanceirosMensais = typeof financeirosMensais.$inferSelect;
export type InsertFinanceirosMensais = typeof financeirosMensais.$inferInsert;

// Desenho de Cargos e Funções
export const cargos = pgTable("cargos", {
  id: serial("id").primaryKey(),
  titulo: varchar("titulo", { length: 256 }).notNull().unique(),
  missao: text("missao").notNull(),
  subordinacao: varchar("subordinacao", { length: 256 }),
  setor: varchar("setor", { length: 128 }).notNull(),
  regimeTrabalho: varchar("regime_trabalho", { length: 128 }),
  jornada: varchar("jornada", { length: 256 }),
  limites: text("limites"),
  condicoesTrabalho: text("condicoes_trabalho"),
  requisitos: text("requisitos"),
  gestaoRiscos: text("gestao_riscos"),
  ferramentasRecursos: text("ferramentas_recursos"),
  integracaoFluxo: text("integracao_fluxo"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type Cargo = typeof cargos.$inferSelect;
export type InsertCargo = typeof cargos.$inferInsert;

export const responsabilidadesCargo = pgTable("responsabilidades_cargo", {
  id: serial("id").primaryKey(),
  cargoId: integer("cargo_id").notNull().references(() => cargos.id, { onDelete: "cascade" }),
  titulo: varchar("titulo", { length: 256 }).notNull(),
  descricao: text("descricao").notNull(),
  ordem: integer("ordem").notNull().default(0),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type ResponsabilidadeCargo = typeof responsabilidadesCargo.$inferSelect;
export type InsertResponsabilidadeCargo = typeof responsabilidadesCargo.$inferInsert;

export const kpisCargo = pgTable("kpis_cargo", {
  id: serial("id").primaryKey(),
  cargoId: integer("cargo_id").notNull().references(() => cargos.id, { onDelete: "cascade" }),
  titulo: varchar("titulo", { length: 256 }).notNull(),
  descricao: text("descricao").notNull(),
  meta: varchar("meta", { length: 256 }),
  ordem: integer("ordem").notNull().default(0),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type KpiCargo = typeof kpisCargo.$inferSelect;
export type InsertKpiCargo = typeof kpisCargo.$inferInsert;

// ─── Análise de Currículos com IA ─────────────────────────────────────────────
export const analiseCurriculos = pgTable("analise_curriculos", {
  id: serial("id").primaryKey(),
  cargoId: integer("cargoId").notNull().references(() => cargosFuncoes.id, { onDelete: "cascade" }),
  curriculoFileName: varchar("curriculoFileName", { length: 256 }).notNull(),
  curriculoUrl: text("curriculoUrl").notNull(),
  curriculoKey: text("curriculoKey").notNull(),
  resultado: text("resultado"),
  status: analiseCurriculoStatusEnum("status").default("pendente").notNull(),
  erroMensagem: text("erroMensagem"),
  uploadedBy: varchar("uploadedBy", { length: 128 }),
  uploadedByName: varchar("uploadedByName", { length: 128 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type AnaliseCurriculo = typeof analiseCurriculos.$inferSelect;
export type InsertAnaliseCurriculo = typeof analiseCurriculos.$inferInsert;

// ─── SINCRONIZAÇÃO COM ERP (CACHING LOCAL) ────────────────────────────────────

// PCP: ordens de produção espelhadas do MubiSys, setores e alertas de prazo.
export const feriados = pgTable("feriados", {
  id: serial("id").primaryKey(),
  data: date("data", { mode: "date" }).notNull().unique(),
  descricao: varchar("descricao", { length: 128 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type Feriado = typeof feriados.$inferSelect;
export type InsertFeriado = typeof feriados.$inferInsert;

export const motivosAtraso = pgTable("motivos_atraso", {
  id: serial("id").primaryKey(),
  motivo: varchar("motivo", { length: 256 }).notNull().unique(),
  ativo: boolean("ativo").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type MotivoAtraso = typeof motivosAtraso.$inferSelect;
export type InsertMotivoAtraso = typeof motivosAtraso.$inferInsert;

export const producaoOrdens = pgTable("producao_ordens", {
  id: serial("id").primaryKey(),
  osNumero: varchar("osNumero", { length: 32 }).notNull().unique(),
  mubisysOsId: integer("mubisysOsId"),
  clienteNome: varchar("clienteNome", { length: 256 }).notNull(),
  clienteId: varchar("clienteId", { length: 64 }),
  descricaoPedido: text("descricaoPedido"),
  dataEntrada: date("dataEntrada", { mode: "date" }).notNull(),
  dataPrazo: date("dataPrazo", { mode: "date" }).notNull(),
  diasUteisTotais: integer("diasUteisTotais").notNull(),
  statusGeral: producaoStatusGeralEnum("statusGeral").default("nao_iniciado").notNull(),
  temPintura: boolean("temPintura").default(false).notNull(),
  temPvcExpandido: boolean("temPvcExpandido").default(false).notNull(),
  temAcrilico: boolean("temAcrilico").default(false).notNull(),
  temGalvanizado: boolean("temGalvanizado").default(false).notNull(),
  temInox: boolean("temInox").default(false).notNull(),
  temPerfil: boolean("temPerfil").default(false).notNull(),
  temLed: boolean("temLed").default(false).notNull(),
  temAdesivo: boolean("temAdesivo").default(false).notNull(),
  temGabarito: boolean("temGabarito").default(false).notNull(),
  materiaisSolda: text("materiais_solda").array().notNull().default([]),
  dataFaturamento: date("dataFaturamento", { mode: "date" }),
  despachoStatus: varchar("despachoStatus", { length: 32 }).default("aguardando_nf").notNull(),
  despachoAutomatico: boolean("despachoAutomatico").default(false).notNull(),
  despachadoEm: timestamp("despachadoEm"),
  despachadoPorId: varchar("despachadoPorId", { length: 128 }),
  despachadoPorNome: varchar("despachadoPorNome", { length: 160 }),
  criadoPor: varchar("criadoPor", { length: 128 }),
  criadoEm: timestamp("criadoEm").defaultNow().notNull(),
  atualizadoEm: timestamp("atualizadoEm").defaultNow().notNull(),
});
export type ProducaoOrdem = typeof producaoOrdens.$inferSelect;
export type InsertProducaoOrdem = typeof producaoOrdens.$inferInsert;

/** Progresso durável do backfill histórico e da sincronização automática do PCP. */
export const pcpSincronizacao = pgTable("pcp_sincronizacao", {
  id: integer("id").primaryKey(),
  implantadoEm: timestamp("implantadoEm").defaultNow().notNull(),
  proximaDataBackfill: date("proximaDataBackfill", { mode: "date" }).default(sql`'2000-01-01'::date`).notNull(),
  backfillConcluidoEm: timestamp("backfillConcluidoEm"),
  ultimaExecucaoEm: timestamp("ultimaExecucaoEm"),
  ultimaFalha: text("ultimaFalha"),
  ordensUltimaExecucao: integer("ordensUltimaExecucao").default(0).notNull(),
});
export type PcpSincronizacao = typeof pcpSincronizacao.$inferSelect;

/** Catálogo administrativo dos processos do PCP e seus vínculos com a Precificação. */
export const pcpProcessos = pgTable("pcp_processos", {
  id: serial("id").primaryKey(),
  chave: varchar("chave", { length: 128 }).notNull().unique(),
  nome: varchar("nome", { length: 128 }).notNull(),
  sequencia: integer("sequencia").notNull().default(0),
  padrao: boolean("padrao").notNull().default(false),
  precificacaoCentro: varchar("precificacaoCentro", { length: 128 }),
  precificacaoProcesso: varchar("precificacaoProcesso", { length: 128 }),
  criadoPor: varchar("criadoPor", { length: 128 }),
  criadoEm: timestamp("criadoEm").defaultNow().notNull(),
  atualizadoEm: timestamp("atualizadoEm").defaultNow().notNull(),
});
export type PcpProcesso = typeof pcpProcessos.$inferSelect;
export type InsertPcpProcesso = typeof pcpProcessos.$inferInsert;

/** Vínculos múltiplos entre uma etapa do PCP e processos da Precificação. */
export const pcpProcessosPrecificacao = pgTable("pcp_processos_precificacao", {
  id: serial("id").primaryKey(),
  pcpProcessoId: integer("pcpProcessoId").notNull().references(() => pcpProcessos.id, { onDelete: "cascade" }),
  precificacaoCentro: varchar("precificacaoCentro", { length: 128 }).notNull(),
  precificacaoProcesso: varchar("precificacaoProcesso", { length: 128 }).notNull(),
  sequencia: integer("sequencia").notNull().default(0),
}, table => ({
  processoIdx: index("pcp_processos_precificacao_processo_idx").on(table.pcpProcessoId, table.sequencia),
  vinculoUidx: uniqueIndex("pcp_processos_precificacao_vinculo_uidx").on(
    table.pcpProcessoId,
    table.precificacaoCentro,
    table.precificacaoProcesso,
  ),
}));
export type PcpProcessoPrecificacao = typeof pcpProcessosPrecificacao.$inferSelect;

export const producaoSetores = pgTable("producao_setores", {
  id: serial("id").primaryKey(),
  ordemId: integer("ordemId").notNull().references(() => producaoOrdens.id, { onDelete: "cascade" }),
  setorNome: varchar("setorNome", { length: 128 }).notNull(),
  colaboradorId: varchar("colaboradorId", { length: 128 }),
  colaboradorNome: varchar("colaboradorNome", { length: 160 }),
  sequencia: integer("sequencia").notNull(),
  status: producaoSetorStatusEnum("status").default("nao_iniciado").notNull(),
  ativo: boolean("ativo").notNull().default(true),
  configManual: boolean("configManual").notNull().default(false),
  cronogramaManual: boolean("cronogramaManual").notNull().default(false),
  diasAlocados: integer("diasAlocados").notNull(),
  dataInicio: date("dataInicio", { mode: "date" }),
  dataFim: date("dataFim", { mode: "date" }),
  dataFimPrevista: date("dataFimPrevista", { mode: "date" }).notNull(),
  cargaPrevista: decimal("cargaPrevista", { precision: 14, scale: 4 }).notNull().default("0"),
  cargaUnidade: varchar("cargaUnidade", { length: 24 }).notNull().default("un"),
  cargaFonte: varchar("cargaFonte", { length: 32 }).notNull().default("pendente"),
  cargaManual: boolean("cargaManual").notNull().default(false),
  emRisco: boolean("emRisco").default(false).notNull(),
  dependeDe: varchar("dependeDe", { length: 256 }),
  atualizadoEm: timestamp("atualizadoEm").defaultNow().notNull(),
});
export type ProducaoSetor = typeof producaoSetores.$inferSelect;
export type InsertProducaoSetor = typeof producaoSetores.$inferInsert;

export const producaoCapacidadesSetor = pgTable("producao_capacidades_setor", {
  id: serial("id").primaryKey(),
  setorNome: varchar("setorNome", { length: 128 }).notNull().unique(),
  colaboradorPadraoId: varchar("colaboradorPadraoId", { length: 128 }),
  colaboradorPadraoNome: varchar("colaboradorPadraoNome", { length: 160 }),
  capacidadeDia: decimal("capacidadeDia", { precision: 14, scale: 4 }).notNull().default("0"),
  unidade: varchar("unidade", { length: 24 }).notNull(),
  atualizadoPor: varchar("atualizadoPor", { length: 128 }),
  atualizadoEm: timestamp("atualizadoEm").defaultNow().notNull(),
});
export type ProducaoCapacidadeSetor = typeof producaoCapacidadesSetor.$inferSelect;

export const producaoAlertas = pgTable("producao_alertas", {
  id: serial("id").primaryKey(),
  ordemId: integer("ordemId").notNull().references(() => producaoOrdens.id, { onDelete: "cascade" }),
  setorId: integer("setorId").references(() => producaoSetores.id, { onDelete: "cascade" }),
  tipoAlerta: producaoAlertaTipoEnum("tipoAlerta").notNull(),
  motivo: varchar("motivo", { length: 256 }),
  motivoAtrasoId: integer("motivoAtrasoId").references(() => motivosAtraso.id),
  descricao: text("descricao"),
  resolvido: boolean("resolvido").default(false).notNull(),
  resolvidoEm: timestamp("resolvidoEm"),
  criadoEm: timestamp("criadoEm").defaultNow().notNull(),
  atualizadoEm: timestamp("atualizadoEm").defaultNow().notNull(),
});
export type ProducaoAlerta = typeof producaoAlertas.$inferSelect;
export type InsertProducaoAlerta = typeof producaoAlertas.$inferInsert;

export const producaoHistoricoAltracoes = pgTable("producao_historico_alteracoes", {
  id: serial("id").primaryKey(),
  ordemId: integer("ordemId").notNull().references(() => producaoOrdens.id, { onDelete: "cascade" }),
  setorId: integer("setorId").references(() => producaoSetores.id, { onDelete: "cascade" }),
  tipoAlteracao: varchar("tipoAlteracao", { length: 128 }).notNull(),
  valorAnterior: text("valorAnterior"),
  valorNovo: text("valorNovo"),
  motivo: text("motivo"),
  alteradoPor: varchar("alteradoPor", { length: 128 }).notNull(),
  criadoEm: timestamp("criadoEm").defaultNow().notNull(),
});
export type ProducaoHistoricoAlteracao = typeof producaoHistoricoAltracoes.$inferSelect;
export type InsertProducaoHistoricoAlteracao = typeof producaoHistoricoAltracoes.$inferInsert;

export const syncLogs = pgTable("sync_logs", {
  id: serial("id").primaryKey(),
  dataExecucao: timestamp("dataExecucao").defaultNow().notNull(),
  quantidadeOsImportadas: integer("quantidadeOsImportadas").default(0).notNull(),
  status: syncStatusEnum("status").default("PENDENTE").notNull(),
  mensagemErro: text("mensagemErro"),
  tempoExecucaoMs: integer("tempoExecucaoMs"),
  proximaExecucao: timestamp("proximaExecucao"),
  criadoEm: timestamp("criadoEm").defaultNow().notNull(),
});
export type SyncLog = typeof syncLogs.$inferSelect;
export type InsertSyncLog = typeof syncLogs.$inferInsert;

// Tabela de Cache Local de OSs do ERP
export const erpOsCache = pgTable("erp_os_cache", {
  id: serial("id").primaryKey(),
  numeroOs: varchar("numeroOs", { length: 32 }).notNull().unique(),
  razaoSocial: varchar("razaoSocial", { length: 256 }),
  cnpj: varchar("cnpj", { length: 20 }),
  email: varchar("email", { length: 320 }),
  cep: varchar("cep", { length: 10 }),
  municipio: varchar("municipio", { length: 128 }),
  estado: varchar("estado", { length: 2 }),
  endereco: text("endereco"),
  telefone: varchar("telefone", { length: 20 }),
  dataEmissao: date("dataEmissao"),
  dataAprovacao: varchar("dataAprovacao", { length: 64 }),
  dataEntregaPrevista: date("dataEntregaPrevista"),
  vendedor: varchar("vendedor", { length: 128 }),
  status: varchar("status", { length: 32 }),
  valorTotal: decimal("valorTotal", { precision: 12, scale: 2 }),
  descricao: text("descricao"),
  dataUltimaAtualizacao: timestamp("dataUltimaAtualizacao").defaultNow().notNull(),
  sincronizadoEm: timestamp("sincronizadoEm").defaultNow().notNull(),
  criadoEm: timestamp("criadoEm").defaultNow().notNull(),
}, (t) => ({
  numeroOsIndex: uniqueIndex("erp_os_cache_numero_os_idx").on(t.numeroOs),
}));
export type ErpOsCache = typeof erpOsCache.$inferSelect;
export type InsertErpOsCache = typeof erpOsCache.$inferInsert;

// ─── TABELAS SEM DEFINIÇÃO PRÉVIA NO SCHEMA (existem no banco real via SQL cru) ───
// Descobertas comparando SHOW TABLES do MySQL de origem contra este arquivo.
// Todas estavam vazias (0 linhas) no momento da migração.

export const clientes = pgTable("clientes", {
  id: serial("id").primaryKey(),
  nome: varchar("nome", { length: 256 }).notNull(),
  cnpj: varchar("cnpj", { length: 32 }),
  email: varchar("email", { length: 256 }),
  telefone: varchar("telefone", { length: 64 }),
  cidade: varchar("cidade", { length: 128 }),
  estado: varchar("estado", { length: 2 }),
  segmento: varchar("segmento", { length: 64 }),
  origem: varchar("origem", { length: 64 }),
  status: clienteCadastroStatusEnum("status").default("prospect"),
  observacoes: text("observacoes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type Cliente = typeof clientes.$inferSelect;
export type InsertCliente = typeof clientes.$inferInsert;

export const crmPropostas = pgTable("crm_propostas", {
  id: serial("id").primaryKey(),
  clienteId: integer("clienteId"),
  clienteNome: varchar("clienteNome", { length: 256 }),
  titulo: varchar("titulo", { length: 256 }).notNull(),
  descricao: text("descricao"),
  valor: decimal("valor", { precision: 12, scale: 2 }),
  status: crmPropostaStatusEnum("status").notNull().default("prospeccao"),
  responsavel: varchar("responsavel", { length: 128 }),
  dataFechamento: date("dataFechamento"),
  motivoPerda: text("motivoPerda"),
  observacoes: text("observacoes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type CrmProposta = typeof crmPropostas.$inferSelect;
export type InsertCrmProposta = typeof crmPropostas.$inferInsert;

export const performanceComercial = pgTable("performance_comercial", {
  id: serial("id").primaryKey(),
  mes: integer("mes").notNull(),
  ano: integer("ano").notNull(),
  vendedor: varchar("vendedor", { length: 128 }).notNull(),
  faturamento: decimal("faturamento", { precision: 14, scale: 2 }).notNull().default("0"),
  quantidadeOs: integer("quantidadeOs").notNull().default(0),
  novosClientes: integer("novosClientes").notNull().default(0),
  ticketMedio: decimal("ticketMedio", { precision: 10, scale: 2 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type PerformanceComercial = typeof performanceComercial.$inferSelect;
export type InsertPerformanceComercial = typeof performanceComercial.$inferInsert;

export const custoLed = pgTable("custo_led", {
  id: serial("id").primaryKey(),
  mes: integer("mes").notNull(),
  ano: integer("ano").notNull(),
  produto: varchar("produto", { length: 128 }).notNull(),
  quantidade: integer("quantidade").notNull().default(0),
  custoUnitario: decimal("custoUnitario", { precision: 10, scale: 2 }).notNull().default("0"),
  custoTotal: decimal("custoTotal", { precision: 12, scale: 2 }).notNull().default("0"),
  fornecedor: varchar("fornecedor", { length: 128 }),
  observacoes: text("observacoes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type CustoLed = typeof custoLed.$inferSelect;
export type InsertCustoLed = typeof custoLed.$inferInsert;

export const cotacoesItens = pgTable("cotacoes_itens", {
  id: serial("id").primaryKey(),
  cotacaoId: integer("cotacaoId").notNull(),
  transportadoraId: integer("transportadoraId"),
  transportadoraNome: varchar("transportadoraNome", { length: 128 }),
  prazoEntrega: varchar("prazoEntrega", { length: 64 }),
  valorFrete: decimal("valorFrete", { precision: 10, scale: 2 }),
  valorTotal: decimal("valorTotal", { precision: 10, scale: 2 }),
  observacoes: text("observacoes"),
  selecionada: boolean("selecionada").default(false),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type CotacaoItem = typeof cotacoesItens.$inferSelect;
export type InsertCotacaoItem = typeof cotacoesItens.$inferInsert;

export const cnqRegistros = pgTable("cnq_registros", {
  id: serial("id").primaryKey(),
  mes: integer("mes").notNull(),
  ano: integer("ano").notNull(),
  categoria: varchar("categoria", { length: 64 }).notNull(),
  descricao: text("descricao"),
  valor: decimal("valor", { precision: 12, scale: 2 }).notNull().default("0"),
  tipo: cnqTipoEnum("tipo").notNull().default("interno"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type CnqRegistro = typeof cnqRegistros.$inferSelect;
export type InsertCnqRegistro = typeof cnqRegistros.$inferInsert;

export const errosPadrao = pgTable("erros_padrao", {
  id: serial("id").primaryKey(),
  codigo: varchar("codigo", { length: 16 }).notNull().unique(),
  descricao: text("descricao").notNull(),
  categoria: varchar("categoria", { length: 64 }),
  setor: varchar("setor", { length: 64 }),
  tipo: cnqTipoEnum("tipo").default("interno"),
  ativo: boolean("ativo").notNull().default(true),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type ErroPadrao = typeof errosPadrao.$inferSelect;
export type InsertErroPadrao = typeof errosPadrao.$inferInsert;

export const ishikawaPlanos = pgTable("ishikawa_planos", {
  id: serial("id").primaryKey(),
  retrabalhoid: integer("retrabalhoid").notNull(),
  problema: text("problema").notNull(),
  efeito: text("efeito"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type IshikawaPlano = typeof ishikawaPlanos.$inferSelect;
export type InsertIshikawaPlano = typeof ishikawaPlanos.$inferInsert;

export const performanceAbc = pgTable("performance_abc", {
  id: serial("id").primaryKey(),
  mes: integer("mes").notNull(),
  ano: integer("ano").notNull(),
  tipo: abcTipoEnum("tipo").notNull(),
  entidade: varchar("entidade", { length: 256 }).notNull(),
  faturamento: decimal("faturamento", { precision: 14, scale: 2 }).notNull().default("0"),
  quantidade: integer("quantidade").notNull().default(0),
  classificacao: abcClassificacaoEnum("classificacao").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type PerformanceAbc = typeof performanceAbc.$inferSelect;
export type InsertPerformanceAbc = typeof performanceAbc.$inferInsert;

export const planosAcaoComercial = pgTable("planos_acao_comercial", {
  id: serial("id").primaryKey(),
  titulo: varchar("titulo", { length: 256 }).notNull(),
  descricao: text("descricao"),
  responsavel: varchar("responsavel", { length: 128 }),
  prazo: date("prazo"),
  status: planoAcaoComercialStatusEnum("status").notNull().default("pendente"),
  prioridade: prioridadeComCriticaEnum("prioridade").default("media"),
  observacoes: text("observacoes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type PlanoAcaoComercial = typeof planosAcaoComercial.$inferSelect;
export type InsertPlanoAcaoComercial = typeof planosAcaoComercial.$inferInsert;

export const planosAcaoQualidade = pgTable("planos_acao_qualidade", {
  id: serial("id").primaryKey(),
  titulo: varchar("titulo", { length: 256 }).notNull(),
  descricao: text("descricao"),
  responsavel: varchar("responsavel", { length: 128 }),
  prazo: date("prazo"),
  status: planoAcaoComercialStatusEnum("status").notNull().default("pendente"),
  prioridade: prioridadeComCriticaEnum("prioridade").default("media"),
  retrabalhoid: integer("retrabalhoid"),
  observacoes: text("observacoes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type PlanoAcaoQualidade = typeof planosAcaoQualidade.$inferSelect;
export type InsertPlanoAcaoQualidade = typeof planosAcaoQualidade.$inferInsert;

export const regulamentos = pgTable("regulamentos", {
  id: serial("id").primaryKey(),
  titulo: varchar("titulo", { length: 256 }).notNull(),
  descricao: text("descricao"),
  categoria: varchar("categoria", { length: 64 }),
  conteudo: text("conteudo"),
  versao: varchar("versao", { length: 16 }).default("1.0"),
  ativo: boolean("ativo").notNull().default(true),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type RegulamentoItem = typeof regulamentos.$inferSelect;
export type InsertRegulamentoItem = typeof regulamentos.$inferInsert;

// ─── Métricas (indicadores livres apurados manualmente, com data) ───────────
export const metricas = pgTable("metricas", {
  id: serial("id").primaryKey(),
  nome: varchar("nome", { length: 256 }).notNull(),
  valor: decimal("valor", { precision: 14, scale: 4 }).notNull(),
  unidade: varchar("unidade", { length: 16 }).default("%"),
  dataApuracao: date("dataApuracao").notNull(),
  observacao: text("observacao"),
  criadoPorNome: varchar("criadoPorNome", { length: 128 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type Metrica = typeof metricas.$inferSelect;
export type InsertMetrica = typeof metricas.$inferInsert;

// ─── Campanhas WhatsApp: cadência, quarentena anti-spam e pós-venda ─────────
// Ver docs/campanhas-whatsapp.md. Datas em colunas `date` (string YYYY-MM-DD):
// "hoje" é sempre calculado em America/Campo_Grande, nunca em UTC.
//
// Categoria NÃO é enum (era nas versões 0045 e anteriores) — o usuário pediu para poder criar/renomear
// categorias pela própria tela, então virou uma tabela (`campanhasWhatsappCategorias`) com "chave" (slug
// imutável, é o que fica gravado em `campanhasWhatsapp.categoria`) e "label" (editável). Arquivar em vez de
// excluir preserva o rótulo de campanhas antigas; exclusão física só é permitida sem nenhuma campanha usando.
export const campanhasWhatsappCategorias = pgTable("campanhas_whatsapp_categorias", {
  id: serial("id").primaryKey(),
  chave: varchar("chave", { length: 64 }).notNull().unique(),
  label: varchar("label", { length: 80 }).notNull(),
  ativo: boolean("ativo").notNull().default(true),
  ordem: integer("ordem").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
export type CampanhaWhatsappCategoria = typeof campanhasWhatsappCategorias.$inferSelect;
export type InsertCampanhaWhatsappCategoria = typeof campanhasWhatsappCategorias.$inferInsert;

// recorrente = lote periódico (próximo envio = último + frequência);
// gatilho_venda = pós-venda (prazo individual: data de faturamento da venda + frequência).
export const campanhaWhatsappTipoEnum = pgEnum("campanha_whatsapp_tipo", ["recorrente", "gatilho_venda"]);
export const campanhaWhatsappStatusEnum = pgEnum("campanha_whatsapp_status", ["ativa", "pausada", "arquivada"]);

export const campanhasWhatsapp = pgTable("campanhas_whatsapp", {
  id: serial("id").primaryKey(),
  nome: varchar("nome", { length: 160 }).notNull(),
  // Chave de campanhasWhatsappCategorias (sem FK de banco — mesma validação em runtime que pageKey/AppRole no
  // resto do app, ver server/routers/campanhasWhatsapp.ts). Fica como string mesmo se a categoria for arquivada.
  categoria: varchar("categoria", { length: 64 }).notNull(),
  // Anotação livre do usuário (objetivo, público-alvo, roteiro combinado...) — só para consulta, não entra em
  // nenhuma regra de negócio.
  descricao: text("descricao"),
  tipo: campanhaWhatsappTipoEnum("tipo").notNull().default("recorrente"),
  frequenciaDias: integer("frequencia_dias").notNull(),
  // Descanso mínimo (dias) que um telefone precisa ter desde QUALQUER campanha antes de entrar nesta. 0 = sem trava.
  quarentenaDias: integer("quarentena_dias").notNull().default(0),
  status: campanhaWhatsappStatusEnum("status").notNull().default("ativa"),
  // Só para gatilho_venda: ignora vendas faturadas antes desta data. Nulo = sem limite (toda venda com prazo
  // vencido e ainda não contatada entra na lista). Existe para o usuário conter a 1ª lista de uma campanha nova.
  gatilhoAPartirDe: date("gatilho_a_partir_de"),
  // Período "fixado" para a lista de contatos (fontes do ERP): filtra pela data em que cada contato entrou no
  // grupo. Nulo no início = desde o primeiro registro do histórico; nulo no fim = até hoje (a lista acompanha
  // sozinha quem vai entrando). Só uma data final escolhida fica congelada.
  periodoInicio: date("periodo_inicio"),
  periodoFim: date("periodo_fim"),
  // ID do template aprovado pela Meta, cadastrado na WTS.Chat. É o que o botão "Disparar" envia; nulo = a
  // campanha ainda não pode disparar pelo sistema (só registrar o disparo à mão).
  wtsTemplateId: varchar("wts_template_id", { length: 120 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
export type CampanhaWhatsapp =typeof campanhasWhatsapp.$inferSelect;
export type InsertCampanhaWhatsapp = typeof campanhasWhatsapp.$inferInsert;

// Um registro por disparo feito. `proximaData` = enviadoEm + frequência VIGENTE naquele momento (fato histórico,
// alimenta o calendário); o "próximo envio" exibido na tela é recalculado com a frequência atual da campanha.
export const campanhasWhatsappDisparos = pgTable("campanhas_whatsapp_disparos", {
  id: serial("id").primaryKey(),
  campanhaId: integer("campanha_id").notNull().references(() => campanhasWhatsapp.id, { onDelete: "cascade" }),
  enviadoEm: date("enviado_em").notNull(),
  proximaData: date("proxima_data"),
  contatosRecebidos: integer("contatos_recebidos").notNull().default(0),
  contatosEnviados: integer("contatos_enviados").notNull().default(0),
  contatosIgnorados: integer("contatos_ignorados").notNull().default(0), // ignorados por quarentena
  contatosInvalidos: integer("contatos_invalidos").notNull().default(0), // telefone inválido ou repetido na lista
  arquivoUrl: varchar("arquivo_url", { length: 512 }),
  arquivoNome: varchar("arquivo_nome", { length: 256 }),
  origem: varchar("origem", { length: 8 }).notNull().default("app"), // "app" | "api"
  observacoes: text("observacoes"),
  registradoPor: varchar("registrado_por", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => ({
  campanhaEnviadoIdx: index("campanhas_whatsapp_disparos_campanha_enviado_idx").on(t.campanhaId, t.enviadoEm),
}));
export type CampanhaWhatsappDisparo = typeof campanhasWhatsappDisparos.$inferSelect;
export type InsertCampanhaWhatsappDisparo = typeof campanhasWhatsappDisparos.$inferInsert;

// Trava anti-spam: uma linha por telefone (só dígitos, com DDI 55) com o ÚLTIMO contato recebido de qualquer
// campanha. Só enxerga envios registrados neste módulo (upload ou API) — Retenção de Clientes Novos e CRM não alimentam.
export const campanhasWhatsappQuarentena = pgTable("campanhas_whatsapp_quarentena", {
  id: serial("id").primaryKey(),
  telefone: varchar("telefone", { length: 20 }).notNull().unique(),
  ultimaCampanhaId: integer("ultima_campanha_id").references(() => campanhasWhatsapp.id, { onDelete: "set null" }),
  ultimoContatoEm: date("ultimo_contato_em").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => ({
  ultimoContatoIdx: index("campanhas_whatsapp_quarentena_ultimo_contato_idx").on(t.ultimoContatoEm),
}));
export type CampanhaWhatsappQuarentena = typeof campanhasWhatsappQuarentena.$inferSelect;
export type InsertCampanhaWhatsappQuarentena = typeof campanhasWhatsappQuarentena.$inferInsert;

// Telefones que pediram para não receber mais mensagens. Vale para TODAS as campanhas e é consultado em toda
// geração de lista e registro de disparo (diferente da quarentena, que é só um descanso de N dias).
export const campanhasWhatsappOptout = pgTable("campanhas_whatsapp_optout", {
  id: serial("id").primaryKey(),
  telefone: varchar("telefone", { length: 20 }).notNull().unique(), // só dígitos, com DDI 55 (normalizarTelefone)
  nome: varchar("nome", { length: 200 }),
  motivo: varchar("motivo", { length: 300 }),
  registradoPor: varchar("registrado_por", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export type CampanhaWhatsappOptout = typeof campanhasWhatsappOptout.$inferSelect;

// Vendas (OS) de campanhas gatilho_venda que já foram contatadas — sem isto o pós-venda re-listaria a mesma venda.
export const campanhasWhatsappGatilhos = pgTable("campanhas_whatsapp_gatilhos", {
  id: serial("id").primaryKey(),
  campanhaId: integer("campanha_id").notNull().references(() => campanhasWhatsapp.id, { onDelete: "cascade" }),
  disparoId: integer("disparo_id").notNull().references(() => campanhasWhatsappDisparos.id, { onDelete: "cascade" }),
  osNumero: varchar("os_numero", { length: 32 }).notNull(),
  telefone: varchar("telefone", { length: 20 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => ({
  campanhaOsUnique: uniqueIndex("campanhas_whatsapp_gatilhos_campanha_os_unique").on(t.campanhaId, t.osNumero),
}));
export type CampanhaWhatsappGatilho = typeof campanhasWhatsappGatilhos.$inferSelect;
export type InsertCampanhaWhatsappGatilho = typeof campanhasWhatsappGatilhos.$inferInsert;

// Modelos de mensagem sugeridos por campanha — mesmo padrão de crm_scripts/retencao_scripts (faixa/estágio
// trocado por campanha). "Excluir" é soft delete (ativo=false), como nos dois padrões acima.
export const campanhasWhatsappScripts = pgTable("campanhas_whatsapp_scripts", {
  id: serial("id").primaryKey(),
  campanhaId: integer("campanha_id").notNull().references(() => campanhasWhatsapp.id, { onDelete: "cascade" }),
  ordem: integer("ordem").notNull().default(0),
  titulo: varchar("titulo", { length: 128 }),
  conteudo: text("conteudo").notNull(),
  ativo: boolean("ativo").notNull().default(true),
  copiaCount: integer("copia_count").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
export type CampanhaWhatsappScript = typeof campanhasWhatsappScripts.$inferSelect;
export type InsertCampanhaWhatsappScript = typeof campanhasWhatsappScripts.$inferInsert;

// "Pasta" de arquivos da campanha (pedido do usuário: um lugar para salvar listas de contatos) — o arquivo em
// si sobe direto para o UploadThing (client/src/lib/upload.ts, rota "documento", mesma do Registrar Disparo);
// esta tabela só guarda a referência. Independente de campanhas_whatsapp_disparos.arquivo_url: aqui não precisa
// ter sido usado num disparo — serve de rascunho/repositório. Excluir remove só o registro, não o arquivo no
// storage (mesmo padrão de biblioteca_arquivos, sem chamada a UTApi.deleteFiles em nenhum router do projeto).
//
// campanhaId é opcional (desde a Fonte de Dados abaixo): um arquivo pode nascer "solto", cadastrado direto
// na tela de Fontes (sem pertencer a nenhuma campanha específica), para servir de audiência reutilizável por
// qualquer campanha via campanhas_whatsapp_fontes — não só como anexo de uma campanha específica.
export const campanhasWhatsappArquivos = pgTable("campanhas_whatsapp_arquivos", {
  id: serial("id").primaryKey(),
  campanhaId: integer("campanha_id").references(() => campanhasWhatsapp.id, { onDelete: "cascade" }),
  nome: varchar("nome", { length: 256 }).notNull(),
  url: varchar("url", { length: 1024 }).notNull(),
  tamanhoBytes: integer("tamanho_bytes").notNull().default(0),
  enviadoPor: varchar("enviado_por", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export type CampanhaWhatsappArquivo = typeof campanhasWhatsappArquivos.$inferSelect;
export type InsertCampanhaWhatsappArquivo = typeof campanhasWhatsappArquivos.$inferInsert;

// ─── Fontes de Dados (Data Sources): audiências reutilizáveis entre campanhas ───────────────────────
// Pedido do usuário: unificar públicos automáticos do ERP (histórico local, sem chamada à API) com listas
// externas (upload). "arquivo" reaproveita campanhas_whatsapp_arquivos (decisão do usuário: fundir os dois
// conceitos em vez de duplicar dado) — o arquivo pode ter nascido solto ou dentro de qualquer campanha; a
// fonte só referencia, e os contatos são extraídos do arquivo sob demanda (parse ao gerar a lista, não
// guardado à parte). Ver server/services/fontesErpCampanhas.ts.
// "campanha_arquivos": fonte sem arquivo próprio — cada campanha que a vincula usa os arquivos anexados na sua
// própria pasta (campanhas_whatsapp_arquivos.campanha_id), ex.: "Prospecção Nacional" com uma lista por campanha.
export const campanhaFonteTipoEnum = pgEnum("campanha_fonte_tipo", ["erp", "arquivo", "campanha_arquivos"]);

export const campanhasWhatsappFontes = pgTable("campanhas_whatsapp_fontes", {
  id: serial("id").primaryKey(),
  tipo: campanhaFonteTipoEnum("tipo").notNull(),
  // Slug estável (mesmo padrão de campanhas_whatsapp_categorias.chave). As 4 fontes "erp" são seed fixo
  // desta migration; fontes "arquivo" ganham chave gerada do label ao serem criadas pelo usuário.
  chave: varchar("chave", { length: 64 }).notNull().unique(),
  label: varchar("label", { length: 120 }).notNull(),
  descricao: text("descricao"),
  // Só para tipo="erp": qual função de resolução chamar (ver RESOLVEDORES_ERP em fontesErpCampanhas.ts).
  consultaErp: varchar("consulta_erp", { length: 64 }),
  // Só para tipo="arquivo": de onde vêm os contatos (parseado sob demanda, não duplicado nesta tabela).
  arquivoId: integer("arquivo_id").references(() => campanhasWhatsappArquivos.id, { onDelete: "cascade" }),
  ativo: boolean("ativo").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
export type CampanhaWhatsappFonte = typeof campanhasWhatsappFontes.$inferSelect;
export type InsertCampanhaWhatsappFonte = typeof campanhasWhatsappFontes.$inferInsert;

// Join N:N — quais fontes uma campanha combina (multi-seleção: ex. "Reativação" = Inativos do ERP + lista
// fria de Google Maps ao mesmo tempo).
export const campanhasWhatsappCampanhaFontes = pgTable("campanhas_whatsapp_campanha_fontes", {
  id: serial("id").primaryKey(),
  campanhaId: integer("campanha_id").notNull().references(() => campanhasWhatsapp.id, { onDelete: "cascade" }),
  fonteId: integer("fonte_id").notNull().references(() => campanhasWhatsappFontes.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, t => ({
  unico: uniqueIndex("campanhas_whatsapp_campanha_fontes_unique").on(t.campanhaId, t.fonteId),
}));
export type CampanhaWhatsappCampanhaFonte = typeof campanhasWhatsappCampanhaFontes.$inferSelect;
export type InsertCampanhaWhatsappCampanhaFonte = typeof campanhasWhatsappCampanhaFontes.$inferInsert;

// Histórico granular por (campanha, telefone) — resolve a "Checagem de Cadência da Campanha" pedida pelo
// usuário: diferente da quarentena global (campanhas_whatsapp_quarentena, "qualquer campanha"), aqui é
// "ESTA campanha especificamente". Mesmo padrão de upsert que nunca recua no tempo. Só é CONSULTADO no
// fluxo novo de geração de lista a partir de Fontes (gerarListaDaCampanha) — não é uma trava adicional no
// registrarDisparo genérico (upload manual continua exatamente como antes); é gravado sempre, sem custo.
export const campanhasWhatsappContatosHistorico = pgTable("campanhas_whatsapp_contatos_historico", {
  id: serial("id").primaryKey(),
  campanhaId: integer("campanha_id").notNull().references(() => campanhasWhatsapp.id, { onDelete: "cascade" }),
  telefone: varchar("telefone", { length: 20 }).notNull(),
  ultimoEnvioEm: date("ultimo_envio_em").notNull(),
  disparoId: integer("disparo_id").references(() => campanhasWhatsappDisparos.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, t => ({
  unico: uniqueIndex("campanhas_whatsapp_contatos_historico_unique").on(t.campanhaId, t.telefone),
}));
export type CampanhaWhatsappContatoHistorico = typeof campanhasWhatsappContatosHistorico.$inferSelect;
export type InsertCampanhaWhatsappContatoHistorico = typeof campanhasWhatsappContatosHistorico.$inferInsert;

// Um item por contato efetivamente enviado num disparo — pedido do usuário (19/10/2026): "Ver envios" no
// Histórico mostra número + status de cada mensagem. `dispararWts` grava estes itens sozinho (origem "auto"),
// com o ID de mensagem da Ceci/WTS.Chat quando a resposta trouxe um reconhecível (`idMensagemWts`); disparos
// antigos ou registrados por outra via (upload, webhook REST) não têm itens até alguém preencher manualmente
// (origem "manual") — sem ID de mensagem, o status desse item nunca pode ser consultado na API. O status em si
// só é preenchido por consulta explícita (botão "Atualizar status"), não automaticamente ao abrir a lista.
export const campanhasWhatsappDisparoItens = pgTable("campanhas_whatsapp_disparo_itens", {
  id: serial("id").primaryKey(),
  disparoId: integer("disparo_id").notNull().references(() => campanhasWhatsappDisparos.id, { onDelete: "cascade" }),
  telefone: varchar("telefone", { length: 20 }).notNull(),
  nome: varchar("nome", { length: 200 }),
  // UUID que a Ceci/WTS.Chat devolve no aceite (`idMensagemWts`). Null = item manual sem ID: nunca consultável.
  wtsMensagemId: varchar("wts_mensagem_id", { length: 64 }),
  // statusUrl que veio junto no aceite (`urlStatusMensagemWts`), quando houver — prioridade na consulta.
  statusUrl: varchar("status_url", { length: 256 }),
  // Último status cru devolvido pela API: QUEUED, SENT, DELIVERED, READ, FAILED... (vocabulário da própria Ceci).
  status: varchar("status", { length: 32 }),
  statusDetalhe: text("status_detalhe"),
  statusConsultadoEm: timestamp("status_consultado_em"),
  origem: varchar("origem", { length: 8 }).notNull().default("auto"), // "auto" (dispararWts) | "manual"
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, t => ({
  disparoIdx: index("campanhas_whatsapp_disparo_itens_disparo_idx").on(t.disparoId),
}));
export type CampanhaWhatsappDisparoItem = typeof campanhasWhatsappDisparoItens.$inferSelect;
export type InsertCampanhaWhatsappDisparoItem = typeof campanhasWhatsappDisparoItens.$inferInsert;

// ─── Agendamentos (Planner): "eu planejo disparar esta campanha neste dia" ──────────────────────────────
// Pedido do usuário 27/09/2026: calendário visual pra AGENDAR (não só ver a previsão calculada pela
// cadência) + um botão simples pra depois confirmar se aquele disparo agendado realmente aconteceu.
// Independente de campanhas_whatsapp_disparos: um agendamento é só um plano/lembrete, não substitui o
// registro formal de disparo (que continua exigindo a lista de contatos) — por isso não tem `disparo_id`
// nem qualquer outro vínculo automático com o log real; é o usuário quem marca "disparado"/"não disparado".
export const campanhaWhatsappAgendamentoStatusEnum = pgEnum("campanha_whatsapp_agendamento_status", ["planejado", "disparado", "nao_disparado"]);


export const campanhasWhatsappAgendamentos = pgTable("campanhas_whatsapp_agendamentos", {
  id: serial("id").primaryKey(),
  campanhaId: integer("campanha_id").notNull().references(() => campanhasWhatsapp.id, { onDelete: "cascade" }),
  dataAgendada: date("data_agendada").notNull(),
  status: campanhaWhatsappAgendamentoStatusEnum("status").notNull().default("planejado"),
  observacoes: text("observacoes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, t => ({
  campanhaDataIdx: index("campanhas_whatsapp_agendamentos_campanha_data_idx").on(t.campanhaId, t.dataAgendada),
}));
export type CampanhaWhatsappAgendamento = typeof campanhasWhatsappAgendamentos.$inferSelect;
export type InsertCampanhaWhatsappAgendamento = typeof campanhasWhatsappAgendamentos.$inferInsert;

/** Configuração opcional do calendário fixo de envios em lotes. */
export const campanhasWhatsappFilas = pgTable(
  "campanhas_whatsapp_filas",
  {
    id: serial("id").primaryKey(),
    campanhaId: integer("campanha_id").notNull().unique().references(() => campanhasWhatsapp.id, { onDelete: "cascade" }),
    quantidadeEnvios: integer("quantidade_envios").notNull(),
    dataInicial: date("data_inicial").notNull(),
    intervaloDias: integer("intervalo_dias").notNull(),
    pausaLotesMinutos: integer("pausa_lotes_minutos").notNull().default(5),
    janelaEnvioAtiva: boolean("janela_envio_ativa").notNull().default(false),
    janelaHoraInicio: varchar("janela_hora_inicio", { length: 5 }).notNull().default("09:00"),
    janelaHoraFim: varchar("janela_hora_fim", { length: 5 }).notNull().default("18:00"),
    janelaDiasSemana: integer("janela_dias_semana").array().notNull().default([1, 2, 3, 4, 5]),
    ativo: boolean("ativo").notNull().default(true),
    configuradoPor: varchar("configurado_por", { length: 128 }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  t => ({
    ativoIdx: index("campanhas_whatsapp_filas_ativo_idx").on(t.ativo),
    janelaValida: check(
      "campanhas_whatsapp_filas_janela_valida",
      sql`NOT ${t.janelaEnvioAtiva} OR (${t.janelaHoraInicio} < ${t.janelaHoraFim} AND cardinality(${t.janelaDiasSemana}) > 0)`
    ),
  })
);
export type CampanhaWhatsappFila = typeof campanhasWhatsappFilas.$inferSelect;

/** Uma linha por disparo do calendário, com progresso persistido. */
export const campanhasWhatsappEnviosProgramados = pgTable(
  "campanhas_whatsapp_envios_programados",
  {
    id: serial("id").primaryKey(),
    filaId: integer("fila_id").notNull().references(() => campanhasWhatsappFilas.id, { onDelete: "cascade" }),
    campanhaId: integer("campanha_id").notNull().references(() => campanhasWhatsapp.id, { onDelete: "cascade" }),
    etapa: integer("etapa").notNull(),
    dataAgendada: date("data_agendada").notNull(),
    templateId: varchar("template_id", { length: 120 }).notNull(),
    versaoEtapas: integer("versao_etapas").notNull().default(1),
    disparoId: integer("disparo_id").references(() => campanhasWhatsappDisparos.id, { onDelete: "set null" }),
    status: varchar("status", { length: 24 }).notNull().default("agendado"),
    totalContatos: integer("total_contatos").notNull().default(0),
    aceitos: integer("aceitos").notNull().default(0),
    entregues: integer("entregues").notNull().default(0),
    falhas: integer("falhas").notNull().default(0),
    proximoProcessamentoEm: timestamp("proximo_processamento_em", { withTimezone: true }),
    ultimoLoteConcluidoEm: timestamp("ultimo_lote_concluido_em", { withTimezone: true }),
    motivoPausa: text("motivo_pausa"),
    iniciadoPor: varchar("iniciado_por", { length: 128 }),
    iniciadoEm: timestamp("iniciado_em", { withTimezone: true }),
    concluidoEm: timestamp("concluido_em", { withTimezone: true }),
    leaseToken: varchar("lease_token", { length: 64 }),
    leaseAte: timestamp("lease_ate", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  t => ({
    etapaUnica: uniqueIndex("campanhas_whatsapp_envios_programados_etapa_unique").on(t.filaId, t.etapa),
    campanhaDataIdx: index("campanhas_whatsapp_envios_programados_campanha_data_idx").on(t.campanhaId, t.dataAgendada),
    workerIdx: index("campanhas_whatsapp_envios_programados_worker_idx").on(t.status, t.proximoProcessamentoEm),
  })
);
export type CampanhaWhatsappEnvioProgramado = typeof campanhasWhatsappEnviosProgramados.$inferSelect;

/** Inscrição persistente: contatos novos entram pela etapa 1 e avançam após aceite. */
export const campanhasWhatsappFilaInscricoes = pgTable(
  "campanhas_whatsapp_fila_inscricoes",
  {
    id: serial("id").primaryKey(),
    campanhaId: integer("campanha_id").notNull().references(() => campanhasWhatsapp.id, { onDelete: "cascade" }),
    telefone: varchar("telefone", { length: 20 }).notNull(),
    nome: varchar("nome", { length: 200 }).notNull().default(""),
    etapaAtual: integer("etapa_atual").notNull().default(1),
    status: varchar("status", { length: 24 }).notNull().default("ativa"),
    ultimoEnvioAceitoEm: timestamp("ultimo_envio_aceito_em", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  t => ({
    campanhaTelefoneUnico: uniqueIndex("campanhas_whatsapp_fila_inscricoes_telefone_unique").on(t.campanhaId, t.telefone),
    campanhaEtapaIdx: index("campanhas_whatsapp_fila_inscricoes_etapa_idx").on(t.campanhaId, t.etapaAtual, t.status),
  })
);

/** Um contato por tentativa na etapa; a chave única protege início e retomada contra duplicação. */
export const campanhasWhatsappFilaItens = pgTable(
  "campanhas_whatsapp_fila_itens",
  {
    id: serial("id").primaryKey(),
    envioProgramadoId: integer("envio_programado_id").notNull().references(() => campanhasWhatsappEnviosProgramados.id, { onDelete: "cascade" }),
    inscricaoId: integer("inscricao_id").notNull().references(() => campanhasWhatsappFilaInscricoes.id, { onDelete: "cascade" }),
    campanhaId: integer("campanha_id").notNull().references(() => campanhasWhatsapp.id, { onDelete: "cascade" }),
    etapa: integer("etapa").notNull(),
    lote: integer("lote").notNull(),
    telefone: varchar("telefone", { length: 20 }).notNull(),
    nome: varchar("nome", { length: 200 }).notNull().default(""),
    templateId: varchar("template_id", { length: 120 }).notNull(),
    status: varchar("status", { length: 24 }).notNull().default("pendente"),
    idMensagemWts: varchar("id_mensagem_wts", { length: 128 }),
    statusEntrega: varchar("status_entrega", { length: 32 }),
    erro: text("erro"),
    tentativas: integer("tentativas").notNull().default(0),
    enviadoEm: timestamp("enviado_em", { withTimezone: true }),
    aceitoEm: timestamp("aceito_em", { withTimezone: true }),
    entregueEm: timestamp("entregue_em", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  t => ({
    envioInscricaoUnico: uniqueIndex("campanhas_whatsapp_fila_itens_envio_inscricao_unique").on(t.envioProgramadoId, t.inscricaoId),
    envioLoteIdx: index("campanhas_whatsapp_fila_itens_envio_lote_idx").on(t.envioProgramadoId, t.lote, t.status),
    mensagemUnica: uniqueIndex("campanhas_whatsapp_fila_itens_mensagem_unique").on(t.idMensagemWts).where(sql`${t.idMensagemWts} IS NOT NULL`),
  })
);

/** Lease global para respeitar as pausas mesmo com workers serverless concorrentes. */
export const campanhasWhatsappMotorEstado = pgTable("campanhas_whatsapp_motor_estado", {
  id: integer("id").primaryKey().default(1),
  proximoEnvioEm: timestamp("proximo_envio_em", { withTimezone: true }),
  leaseToken: varchar("lease_token", { length: 64 }),
  leaseAte: timestamp("lease_ate", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// ─── ESCOLA CORPORATIVA ─────────────────────────────────────────────────────
// Tentativas guardam um snapshot completo do questionário (incluindo gabarito)
// para que mudanças futuras no conteúdo não alterem a correção histórica.
export const trainingSectors = pgTable(
  "training_sectors",
  {
    id: serial("id").primaryKey(),
    name: varchar("name", { length: 128 }).notNull(),
    slug: varchar("slug", { length: 160 }).notNull(),
    description: text("description").notNull().default(""),
    position: integer("position").notNull().default(0),
    isPublished: boolean("is_published").notNull().default(false),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  t => ({ slugUnique: uniqueIndex("training_sectors_slug_uq").on(t.slug) })
);
export type TrainingSector = typeof trainingSectors.$inferSelect;

export const trainingSubjects = pgTable(
  "training_subjects",
  {
    id: serial("id").primaryKey(),
    sectorId: integer("sector_id")
      .notNull()
      .references(() => trainingSectors.id, { onDelete: "restrict" }),
    title: varchar("title", { length: 180 }).notNull(),
    slug: varchar("slug", { length: 200 }).notNull(),
    description: text("description").notNull().default(""),
    sourceReference: varchar("source_reference", { length: 256 }),
    version: integer("version").notNull().default(1),
    position: integer("position").notNull().default(0),
    isPublished: boolean("is_published").notNull().default(false),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  t => ({
    slugUnique: uniqueIndex("training_subjects_slug_uq").on(t.slug),
    sectorIdx: index("training_subjects_sector_idx").on(t.sectorId, t.position),
  })
);
export type TrainingSubject = typeof trainingSubjects.$inferSelect;

export const trainingLessons = pgTable(
  "training_lessons",
  {
    id: serial("id").primaryKey(),
    subjectId: integer("subject_id")
      .notNull()
      .references(() => trainingSubjects.id, { onDelete: "restrict" }),
    title: varchar("title", { length: 180 }).notNull(),
    summary: text("summary").notNull().default(""),
    content: text("content").notNull(),
    version: integer("version").notNull().default(1),
    position: integer("position").notNull().default(0),
    isPublished: boolean("is_published").notNull().default(false),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  t => ({ subjectIdx: index("training_lessons_subject_idx").on(t.subjectId, t.position) })
);
export type TrainingLesson = typeof trainingLessons.$inferSelect;

export const trainingAssessments = pgTable(
  "training_assessments",
  {
    id: serial("id").primaryKey(),
    subjectId: integer("subject_id")
      .notNull()
      .references(() => trainingSubjects.id, { onDelete: "restrict" }),
    title: varchar("title", { length: 180 }).notNull(),
    description: text("description").notNull().default(""),
    allowPractice: boolean("allow_practice").notNull().default(true),
    allowFormal: boolean("allow_formal").notNull().default(true),
    version: integer("version").notNull().default(1),
    position: integer("position").notNull().default(0),
    isPublished: boolean("is_published").notNull().default(false),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  t => ({ subjectIdx: index("training_assessments_subject_idx").on(t.subjectId, t.position) })
);
export type TrainingAssessment = typeof trainingAssessments.$inferSelect;

export const trainingAssessmentMaterials = pgTable(
  "training_assessment_materials",
  {
    id: serial("id").primaryKey(),
    assessmentId: integer("assessment_id")
      .notNull()
      .references(() => trainingAssessments.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 255 }).notNull(),
    url: text("url").notNull(),
    fileKey: varchar("file_key", { length: 255 }).notNull(),
    mimeType: varchar("mime_type", { length: 150 }).notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    uploadedBy: text("uploaded_by").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  t => ({
    assessmentCreatedIdx: index(
      "training_assessment_materials_assessment_created_idx"
    ).on(t.assessmentId, t.createdAt),
    fileKeyUnique: uniqueIndex("training_assessment_materials_file_key_uq").on(
      t.fileKey
    ),
    sizeBytesCheck: check(
      "training_assessment_materials_size_check",
      sql`${t.sizeBytes} BETWEEN 1 AND 33554432`
    ),
  })
);
export type TrainingAssessmentMaterial =
  typeof trainingAssessmentMaterials.$inferSelect;

export const trainingExamAssignments = pgTable(
  "training_exam_assignments",
  {
    id: serial("id").primaryKey(),
    assessmentId: integer("assessment_id")
      .notNull()
      .references(() => trainingAssessments.id, { onDelete: "cascade" }),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    maxAttempts: integer("max_attempts").notNull().default(1),
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  t => ({
    assessmentCreatedIdx: index("training_exam_assignments_assessment_created_idx").on(
      t.assessmentId,
      t.createdAt
    ),
    maxAttemptsCheck: check(
      "training_exam_assignments_max_attempts_check",
      sql`${t.maxAttempts} BETWEEN 1 AND 20`
    ),
  })
);
export type TrainingExamAssignment = typeof trainingExamAssignments.$inferSelect;

export const trainingExamAssignmentStudents = pgTable(
  "training_exam_assignment_students",
  {
    id: serial("id").primaryKey(),
    assignmentId: integer("assignment_id")
      .notNull()
      .references(() => trainingExamAssignments.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    assignedAt: timestamp("assigned_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  t => ({
    assignmentStudentUnique: uniqueIndex(
      "training_exam_assignment_students_assignment_user_uq"
    ).on(t.assignmentId, t.userId),
    userAssignmentIdx: index(
      "training_exam_assignment_students_user_assignment_idx"
    ).on(t.userId, t.assignmentId),
  })
);
export type TrainingExamAssignmentStudent =
  typeof trainingExamAssignmentStudents.$inferSelect;

export const trainingQuestionTypes = [
  "multiple_choice",
  "multiple_select",
  "matching",
  "sum",
  "fill_blank",
  "ordering",
  "best_response",
  "negotiation",
  "true_false",
  "yes_no_matrix",
  "short_answer",
] as const;
export type TrainingQuestionType = (typeof trainingQuestionTypes)[number];

export type TrainingQuestionOption = {
  id: string;
  text: string;
  correct?: boolean;
  feedback?: string;
  score?: number;
  value?: number;
  nextNodeId?: string | null;
  criteriaScores?: Record<string, number>;
};
export type TrainingQuestionNode = {
  id: string;
  clientText: string;
  options: TrainingQuestionOption[];
};
export type TrainingQuestionStatement = {
  id: string;
  text: string;
  correctBoolean: boolean;
  feedback?: string;
};
export type TrainingQuestionConfig = {
  options?: TrainingQuestionOption[];
  allowPartialCredit?: boolean;
  leftItems?: Array<{ id: string; text: string }>;
  rightItems?: Array<{ id: string; text: string }>;
  correctPairs?: Array<{ leftId: string; rightId: string }>;
  blanks?: Array<{ id: string; acceptedAnswers: string[] }>;
  correctBoolean?: boolean;
  statements?: TrainingQuestionStatement[];
  acceptedAnswers?: string[];
  steps?: Array<{ id: string; text: string }>;
  correctOrder?: string[];
  nodes?: TrainingQuestionNode[];
  explanation?: string;
  expectedAnswer?: string;
  finalFeedback?: string;
};

export const trainingQuestions = pgTable(
  "training_questions",
  {
    id: serial("id").primaryKey(),
    assessmentId: integer("assessment_id")
      .notNull()
      .references(() => trainingAssessments.id, { onDelete: "cascade" }),
    questionKey: varchar("question_key", { length: 80 }).notNull(),
    type: varchar("type", { length: 32 }).$type<TrainingQuestionType>().notNull(),
    prompt: text("prompt").notNull(),
    config: jsonb("config").$type<TrainingQuestionConfig>().notNull(),
    points: integer("points").notNull().default(1),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  t => ({
    assessmentIdx: index("training_questions_assessment_idx").on(t.assessmentId, t.position),
    questionKeyUnique: uniqueIndex("training_questions_assessment_key_uq").on(
      t.assessmentId,
      t.questionKey
    ),
  })
);
export type TrainingQuestion = typeof trainingQuestions.$inferSelect;

export const trainingAttempts = pgTable(
  "training_attempts",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    assessmentId: integer("assessment_id")
      .notNull()
      .references(() => trainingAssessments.id, { onDelete: "restrict" }),
    assignmentStudentId: integer("assignment_student_id").references(
      () => trainingExamAssignmentStudents.id,
      { onDelete: "set null" }
    ),
    mode: varchar("mode", { length: 16 }).notNull(),
    status: varchar("status", { length: 16 }).notNull().default("in_progress"),
    assessmentVersion: integer("assessment_version").notNull(),
    snapshot: jsonb("snapshot").$type<Record<string, unknown>>().notNull(),
    score: decimal("score", { precision: 7, scale: 2 }),
    pointsEarned: decimal("points_earned", { precision: 8, scale: 2 }),
    pointsPossible: decimal("points_possible", { precision: 8, scale: 2 }),
    startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  t => ({
    userIdx: index("training_attempts_user_idx").on(t.userId, t.startedAt),
    assessmentIdx: index("training_attempts_assessment_idx").on(t.assessmentId, t.startedAt),
    assignmentStudentIdx: index("training_attempts_assignment_student_idx").on(
      t.assignmentStudentId,
      t.startedAt
    ),
  })
);
export type TrainingAttempt = typeof trainingAttempts.$inferSelect;

export const trainingAttemptAnswers = pgTable(
  "training_attempt_answers",
  {
    id: serial("id").primaryKey(),
    attemptId: integer("attempt_id")
      .notNull()
      .references(() => trainingAttempts.id, { onDelete: "cascade" }),
    questionKey: varchar("question_key", { length: 80 }).notNull(),
    stepKey: varchar("step_key", { length: 80 }),
    response: jsonb("response").$type<unknown>().notNull(),
    pointsAwarded: decimal("points_awarded", { precision: 8, scale: 2 }).notNull().default("0"),
    isCorrect: boolean("is_correct"),
    isTerminal: boolean("is_terminal").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  t => ({
    attemptQuestionIdx: index("training_answers_attempt_question_idx").on(
      t.attemptId,
      t.questionKey,
      t.createdAt
    ),
  })
);
export type TrainingAttemptAnswer = typeof trainingAttemptAnswers.$inferSelect;

export const trainingLessonProgress = pgTable(
  "training_lesson_progress",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    lessonId: integer("lesson_id")
      .notNull()
      .references(() => trainingLessons.id, { onDelete: "cascade" }),
    lessonVersion: integer("lesson_version").notNull().default(1),
    completedAt: timestamp("completed_at", { withTimezone: true }).defaultNow().notNull(),
  },
  t => ({
    userLessonUnique: uniqueIndex("training_lesson_progress_user_lesson_uq").on(
      t.userId,
      t.lessonId
    ),
  })
);

export const trainingEnrollments = pgTable(
  "training_enrollments",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    subjectId: integer("subject_id")
      .notNull()
      .references(() => trainingSubjects.id, { onDelete: "cascade" }),
    enrolledAt: timestamp("enrolled_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  t => ({
    userSubjectUnique: uniqueIndex("training_enrollments_user_subject_uq").on(
      t.userId,
      t.subjectId
    ),
    subjectEnrolledAtIdx: index("training_enrollments_subject_enrolled_at_idx").on(
      t.subjectId,
      t.enrolledAt
    ),
  })
);

export const trainingLessonVersions = pgTable(
  "training_lesson_versions",
  {
    id: serial("id").primaryKey(),
    lessonId: integer("lesson_id")
      .notNull()
      .references(() => trainingLessons.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    title: varchar("title", { length: 180 }).notNull(),
    summary: text("summary").notNull().default(""),
    content: text("content").notNull(),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  t => ({
    lessonVersionUnique: uniqueIndex("training_lesson_versions_lesson_version_uq").on(
      t.lessonId,
      t.version
    ),
    lessonIdx: index("training_lesson_versions_lesson_idx").on(t.lessonId, t.createdAt),
  })
);

// ─── COTAÇÕES EXTERNAS DE FORNECEDORES (comparativo de preços) ───────────────
// Permite cadastrar cotações recebidas de qualquer fornecedor — incluindo
// empresas que nunca trabalhamos — e comparar preços com o histórico de
// compras (NFs) já registradas, suportando a decisão de compra.
// Funcionalidades solicitadas:
// 1) Valores cobrados nos últimos pedidos ao linkar orçamento com produtos.
// 2) Cotação de outros fornecedores que trabalham com o mesmo item.
// 3) Admitir cotação de empresa que nunca trabalhamos, para comparar preço.

export const cotacaoExternaFornecedor = pgTable(
  "cotacao_externa_fornecedor",
  {
    id: serial("id").primaryKey(),
    cnpj: varchar("cnpj", { length: 18 }).notNull(),
    nomeFantasia: varchar("nome_fantasia", { length: 256 }).notNull(),
    razaoSocial: varchar("razao_social", { length: 256 }),
    telefone: varchar("telefone", { length: 32 }),
    email: varchar("email", { length: 256 }),
    cidade: varchar("cidade", { length: 128 }),
    estado: varchar("estado", { length: 2 }),
    observacoes: text("observacoes"),
    jaTrabalhamos: boolean("ja_trabalhamos").default(false).notNull(),
    criadoPor: text("criado_por"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  t => ({
    cnpjIdx: index("cotacao_externa_fornecedor_cnpj_idx").on(t.cnpj),
  })
);
export type CotacaoExternaFornecedor = typeof cotacaoExternaFornecedor.$inferSelect;
export type InsertCotacaoExternaFornecedor =
  typeof cotacaoExternaFornecedor.$inferInsert;

export const cotacaoExternaItem = pgTable(
  "cotacao_externa_item",
  {
    id: serial("id").primaryKey(),
    fornecedorId: integer("fornecedor_id")
      .notNull()
      .references(() => cotacaoExternaFornecedor.id, { onDelete: "cascade" }),
    codigoFornecedor: varchar("codigo_fornecedor", { length: 64 }),
    descricao: varchar("descricao", { length: 512 }).notNull(),
    unidade: varchar("unidade", { length: 16 }).notNull(),
    precoUnitario: decimal("preco_unitario", { precision: 14, scale: 6 }).notNull(),
    precoTotal: decimal("preco_total", { precision: 14, scale: 2 }),
    quantidade: decimal("quantidade", { precision: 14, scale: 4 }),
    dataCotacao: varchar("data_cotacao", { length: 32 }),
    validadeDias: integer("validade_dias"),
    condicaoPagamento: varchar("condicao_pagamento", { length: 128 }),
    prazoEntrega: varchar("prazo_entrega", { length: 128 }),
    arquivoOrigemUrl: text("arquivo_origem_url"),
    materiaPrimaId: integer("materia_prima_id").references(
      () => materiasPrimas.id,
      { onDelete: "set null" }
    ),
    vinculadoAoItemNf: boolean("vinculado_ao_item_nf").default(false).notNull(),
    criadoPor: text("criado_por"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  t => ({
    fornecedorIdx: index("cotacao_externa_item_fornecedor_idx").on(
      t.fornecedorId
    ),
    materiaPrimaIdx: index("cotacao_externa_item_materia_prima_idx").on(
      t.materiaPrimaId
    ),
  })
);
export type CotacaoExternaItem = typeof cotacaoExternaItem.$inferSelect;
export type InsertCotacaoExternaItem =
  typeof cotacaoExternaItem.$inferInsert;

export const cotacaoExternaVinculo = pgTable(
  "cotacao_externa_vinculo",
  {
    id: serial("id").primaryKey(),
    // Referência livre ao item de cotação/NF de origem (texto, pois não há
    // tabela de NF de compra neste repositório — o vínculo é informativo).
    descricaoOrigem: varchar("descricao_origem", { length: 256 }).notNull(),
    cotacaoItemId: integer("cotacao_item_id")
      .notNull()
      .references(() => cotacaoExternaItem.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  t => ({
    cotacaoItemIdx: index("cotacao_externa_vinculo_cotacao_item_idx").on(
      t.cotacaoItemId
    ),
  })
);
export type CotacaoExternaVinculo = typeof cotacaoExternaVinculo.$inferSelect;
export type InsertCotacaoExternaVinculo =
  typeof cotacaoExternaVinculo.$inferInsert;

/**
 * Auditoria de atualização de custo da matéria-prima a partir de uma cotação
 * externa. Registra quem mudou, quando, qual matéria-prima, qual cotação foi
 * a origem, o valor antes e depois, e se o valor foi efetivamente gravado no
 * espelho local do MubiSys (materias_primas.custo_unitario).
 */
export const cotacaoExternaAtualizacaoCusto = pgTable(
  "cotacao_externa_atualizacao_custo",
  {
    id: serial("id").primaryKey(),
    materiaPrimaId: integer("materia_prima_id")
      .notNull()
      .references(() => materiasPrimas.id, { onDelete: "restrict" }),
    cotacaoItemId: integer("cotacao_item_id")
      .notNull()
      .references(() => cotacaoExternaItem.id, { onDelete: "restrict" }),
    custoAnterior: decimal("custo_anterior", { precision: 14, scale: 6 }),
    custoNovo: decimal("custo_novo", { precision: 14, scale: 6 }).notNull(),
    unidade: varchar("unidade", { length: 16 }).notNull(),
    observacao: text("observacao"),
    criadoPor: text("criado_por"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  t => ({
    materiaPrimaIdx: index("cotacao_externa_atualizacao_custo_mp_idx").on(
      t.materiaPrimaId
    ),
    cotacaoItemIdx: index("cotacao_externa_atualizacao_custo_item_idx").on(
      t.cotacaoItemId
    ),
  })
);
export type CotacaoExternaAtualizacaoCusto =
  typeof cotacaoExternaAtualizacaoCusto.$inferSelect;
export type InsertCotacaoExternaAtualizacaoCusto =
  typeof cotacaoExternaAtualizacaoCusto.$inferInsert;

export const nfCompraImportacoes = pgTable(
  "nf_compra_importacoes",
  {
    id: serial("id").primaryKey(),
    numero: varchar("numero", { length: 64 }),
    serie: varchar("serie", { length: 16 }),
    chaveAcesso: varchar("chave_acesso", { length: 64 }),
    cnpjFornecedor: varchar("cnpj_fornecedor", { length: 18 }).notNull(),
    nomeFornecedor: varchar("nome_fornecedor", { length: 256 }),
    dataEmissao: varchar("data_emissao", { length: 32 }),
    valorProdutos: decimal("valor_produtos", { precision: 14, scale: 2 }).notNull(),
    valorFreteNf: decimal("valor_frete_nf", { precision: 14, scale: 2 }).default("0").notNull(),
    pesoLiquidoTotalKg: decimal("peso_liquido_total_kg", { precision: 12, scale: 3 }),
    // Modo/critério do frete. Mantém os códigos antigos "valor_total" e
    // "por_kg"; os novos são "gratis", "total_peso", "total_qtd",
    // "total_valor" ou "total_valor_ipi".
    modoRateioFrete: varchar("modo_rateio_frete", { length: 16 })
      .default("valor_total")
      .notNull(),
    freteValorPorKg: decimal("frete_valor_por_kg", { precision: 10, scale: 4 }),
    percentualIcms: decimal("percentual_icms", { precision: 5, scale: 2 })
      .default("10")
      .notNull(),
    arquivoOriginalUrl: text("arquivo_original_url"),
    arquivoTipo: varchar("arquivo_tipo", { length: 16 }), // "xml" | "html"
    status: varchar("status", { length: 24 }).default("rascunho").notNull(), // rascunho, calibrando, concluida
    criadoPor: text("criado_por").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    concluidoEm: timestamp("concluido_em"),
  },
  t => ({
    chaveAcessoUq: uniqueIndex("nf_compra_importacoes_chave_acesso_uq").on(
      t.chaveAcesso
    ),
    fornecedorIdx: index("nf_compra_importacoes_fornecedor_idx").on(
      t.cnpjFornecedor
    ),
  })
);
export type NfCompraImportacao = typeof nfCompraImportacoes.$inferSelect;
export type InsertNfCompraImportacao = typeof nfCompraImportacoes.$inferInsert;

// Cada item/linha extra?do do XML ou HTML da NF, com a linkagem e o c?lculo.
export const nfCompraItens = pgTable(
  "nf_compra_itens",
  {
    id: serial("id").primaryKey(),
    importacaoId: integer("importacao_id")
      .notNull()
      .references(() => nfCompraImportacoes.id, { onDelete: "cascade" }),
    numeroItem: integer("numero_item").notNull(), // ordem na NF (nItem do XML)
    codigoFornecedor: varchar("codigo_fornecedor", { length: 64 }).notNull(), // cProd ? chave de mem?ria (est?vel entre NFs, ao contr?rio do texto livre)
    descricaoNf: text("descricao_nf").notNull(), // xProd ? texto bruto do fornecedor, s? exibi??o
    ncm: varchar("ncm", { length: 16 }),
    unidadeCompra: varchar("unidade_compra", { length: 16 }).notNull(), // uCom: KG, UN, LT, ML, M2
    unidadeCompraConversao: varchar("unidade_compra_conversao", { length: 16 }), // unidade escolhida para interpretar a quantidade no fator; unidadeCompra mantém o XML bruto
    quantidade: decimal("quantidade", { precision: 14, scale: 4 }).notNull(),
    valorUnitario: decimal("valor_unitario", { precision: 14, scale: 6 }).notNull(),
    valorTotalItem: decimal("valor_total_item", { precision: 14, scale: 2 }).notNull(),

    // ??? Linkagem (edit?vel pelo usu?rio; pr?-preenchida pela mem?ria) ???
    materiaPrimaId: integer("materia_prima_id").references(
      () => materiasPrimas.id,
      { onDelete: "set null" }
    ),
    origemVinculo: varchar("origem_vinculo", { length: 16 }), // "memoria" | "manual" | null (ainda sem link)
    unidadeErp: varchar("unidade_erp", { length: 16 }), // ML, M2, UN, LT ? o que o Mubisys consome
    fatorConversao: decimal("fator_conversao", { precision: 16, scale: 8 }), // 1 unidade_compra = fator unidade_erp
    origemFator: varchar("origem_fator", { length: 24 }), // "cadastro_densidade" | "cadastro_chapa" | "memoria" | "manual"

    // Explica??o textual de COMO o fatorConversao foi obtido, fixada no momento
    // da confirma??o (ex: "Perfil-tira: 0,50mm espessura ? 80mm largura ?
    // 7,93 g/cm? = 0,317 kg/m ? 1 kg = 3,1546 ml"). Sobrevive a mudan?as
    // futuras no cadastro da MP ? ? o que o painel de auditoria mostra.
    baseCalculoTexto: text("base_calculo_texto"),

    // ??? Resultado do c?lculo (gravado ao concluir a importa??o) ???
    rateioFrete: decimal("rateio_frete", { precision: 14, scale: 4 }),
    rateioIcms: decimal("rateio_icms", { precision: 14, scale: 4 }),
    custoItemTotal: decimal("custo_item_total", { precision: 14, scale: 4 }),
    quantidadeErp: decimal("quantidade_erp", { precision: 14, scale: 4 }),
    custoRealErp: decimal("custo_real_erp", { precision: 14, scale: 6 }),
    custoCadastradoErp: decimal("custo_cadastrado_erp", { precision: 14, scale: 6 }), // lido de materias_primas no momento do c?lculo
    divergenciaPct: decimal("divergencia_pct", { precision: 8, scale: 4 }),
    defasado: boolean("defasado").notNull().default(false),
  },
  t => ({
    importacaoIdx: index("nf_compra_itens_importacao_idx").on(t.importacaoId),
    materiaPrimaIdx: index("nf_compra_itens_materia_prima_idx").on(
      t.materiaPrimaId
    ),
  })
);
export type NfCompraItem = typeof nfCompraItens.$inferSelect;
export type InsertNfCompraItem = typeof nfCompraItens.$inferInsert;

// MEM?RIA: v?nculo aprendido entre (fornecedor + c?digo do produto na NF,
// `cProd` do XML ? est?vel entre notas, ao contr?rio do texto livre `xProd`)
// e (mat?ria-prima do Radrasys + unidade/fator de convers?o). ? o que faz o
// sistema "ficar mais h?bil sozinho": a 1? NF de um fornecedor exige
// calibra??o manual item a item; da 2? NF em diante, todo c?digo j? visto
// chega pr?-preenchido (sugest?o com confian?a "alta" em sugerirVinculo) ?
// o usu?rio s? confirma. Toda confirma??o grava aqui via upsert: a mesma
// chave (fornecedor+c?digo) sempre reflete a ?LTIMA decis?o humana, nunca
// acumula vers?es divergentes nem fica presa a um erro antigo.
export const nfMpVinculos = pgTable(
  "nf_mp_vinculos",
  {
    id: serial("id").primaryKey(),
    cnpjFornecedor: varchar("cnpj_fornecedor", { length: 18 }).notNull(),
    codigoFornecedor: varchar("codigo_fornecedor", { length: 64 }).notNull(),
    // Guardada s? para a tela de mem?ria mostrar texto leg?vel ao gestor;
    // nunca ? a chave de busca (o c?digo acima ?).
    descricaoReferencia: text("descricao_referencia").notNull(),
    materiaPrimaId: integer("materia_prima_id")
      .notNull()
      .references(() => materiasPrimas.id, { onDelete: "cascade" }),
    unidadeCompraNf: varchar("unidade_compra_nf", { length: 16 }), // uCom da NF usada na última confirmação; null para memórias antigas
    unidadeCompraConversao: varchar("unidade_compra_conversao", { length: 16 }), // origem escolhida no assistente; null em memórias antigas
    unidadeErp: varchar("unidade_erp", { length: 16 }).notNull(),
    fatorConversao: decimal("fator_conversao", { precision: 16, scale: 8 }).notNull(),
    origemFator: varchar("origem_fator", { length: 24 }).notNull(),
    baseCalculoTexto: text("base_calculo_texto"),
    vezesUsado: integer("vezes_usado").notNull().default(1),
    confirmadoPor: text("confirmado_por").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  t => ({
    // O mesmo c?digo de fornecedores diferentes pode significar mat?ria-prima
    // diferente (cada fornecedor tem sua pr?pria tabela de c?digos).
    chaveUq: uniqueIndex("nf_mp_vinculos_chave_uq").on(
      t.cnpjFornecedor,
      t.codigoFornecedor
    ),
  })
);
export type NfMpVinculo = typeof nfMpVinculos.$inferSelect;
export type InsertNfMpVinculo = typeof nfMpVinculos.$inferInsert;

// Documentos comerciais imutáveis: nova revisão de cotação recebe nova chave.
export const comprasCotacoes = pgTable("compras_cotacoes", {
  id: serial("id").primaryKey(), chave: uuid("chave").notNull().unique(),
  fornecedor: varchar("fornecedor", { length: 256 }).notNull(), cnpjFornecedor: varchar("cnpj_fornecedor", { length: 18 }),
  dataCotacao: varchar("data_cotacao", { length: 10 }).notNull(), validadeDias: integer("validade_dias"),
  condicaoPagamento: text("condicao_pagamento"), prazoEntrega: text("prazo_entrega"),
  frete: decimal("frete", { precision: 18, scale: 2 }), total: decimal("total", { precision: 18, scale: 2 }).notNull(),
  nomeArquivo: text("nome_arquivo"), observacoes: text("observacoes"),
  arquivoPdfUrl: text("arquivo_pdf_url"), arquivoPdfKey: varchar("arquivo_pdf_key", { length: 256 }),
  arquivoPdfSha256: varchar("arquivo_pdf_sha256", { length: 64 }), arquivoPdfTamanho: integer("arquivo_pdf_tamanho"),
  freteModo: varchar("frete_modo", { length: 16 }), freteValorInformado: decimal("frete_valor_informado", { precision: 18, scale: 4 }), pesoFreteKg: decimal("peso_frete_kg", { precision: 18, scale: 3 }),
  criadoPor: text("criado_por"), createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const comprasCotacaoItens = pgTable("compras_cotacao_itens", {
  id: serial("id").primaryKey(), cotacaoId: integer("cotacao_id").notNull().references(() => comprasCotacoes.id, { onDelete: "restrict" }),
  codigo: text("codigo"), descricao: text("descricao").notNull(),
  materiaPrimaId: integer("materia_prima_id").references(() => materiasPrimas.id, { onDelete: "restrict" }), nomeMateriaPrima: text("nome_materia_prima"),
  quantidade: decimal("quantidade", { precision: 18, scale: 6 }).notNull(), unidade: varchar("unidade", { length: 80 }).notNull(),
  precoUnitario: decimal("preco_unitario", { precision: 18, scale: 6 }).notNull(),
  icmsAliquota: decimal("icms_aliquota", { precision: 8, scale: 4 }),
  icmsValor: decimal("icms_valor", { precision: 18, scale: 2 }),
  ipiAliquota: decimal("ipi_aliquota", { precision: 8, scale: 4 }),
  ipiValor: decimal("ipi_valor", { precision: 18, scale: 2 }),
  totalFornecedor: decimal("total_fornecedor", { precision: 18, scale: 2 }),
  pesoUnitarioKg: decimal("peso_unitario_kg", { precision: 18, scale: 6 }),
  pesoTotalKg: decimal("peso_total_kg", { precision: 18, scale: 6 }),
  unidadeOrigem: varchar("unidade_origem", { length: 80 }), unidadeDestino: varchar("unidade_destino", { length: 80 }),
  fatorConversao: decimal("fator_conversao", { precision: 24, scale: 8 }), formula: text("formula"),
  custoMubisys: decimal("custo_mubisys", { precision: 18, scale: 6 }),
}, t => ({ cotacaoIdx: index("compras_cotacao_itens_cotacao_idx").on(t.cotacaoId), mpIdx: index("compras_cotacao_itens_mp_idx").on(t.materiaPrimaId) }));
export const comprasOrdens = pgTable("compras_ordens", {
  id: serial("id").primaryKey(), chave: uuid("chave").notNull().unique(),
  cotacaoId: integer("cotacao_id").notNull().references(() => comprasCotacoes.id, { onDelete: "restrict" }),
  comprador: jsonb("comprador").$type<import("../shared/compras-cotacoes").CompradorCompra>().notNull(),
  nomeComprador: varchar("nome_comprador", { length: 256 }).default("").notNull(),
  pagamento: varchar("pagamento", { length: 16 }).notNull(), condicaoPagamento: text("condicao_pagamento").notNull(),
  transportadora: text("transportadora").notNull(), numeroColeta: text("numero_coleta").notNull(),
  frete: decimal("frete", { precision: 18, scale: 2 }).notNull(), total: decimal("total", { precision: 18, scale: 2 }).notNull(),
  descontoTotal: decimal("desconto_total", { precision: 18, scale: 2 }).default("0").notNull(),
  dataPrevistaEntrega: varchar("data_prevista_entrega", { length: 10 }),
  comparacaoCotacoes: jsonb("comparacao_cotacoes").$type<import("../shared/compras-cotacoes").ComparacaoCotacoesSnapshot | null>(),
  statusAprovacao: varchar("status_aprovacao", { length: 16 }).default("dispensada").notNull(),
  aprovacaoPor: text("aprovacao_por"), aprovacaoNome: varchar("aprovacao_nome", { length: 256 }), aprovacaoEm: timestamp("aprovacao_em"),
  observacoes: text("observacoes").notNull(), itens: jsonb("itens").$type<import("../shared/compras-cotacoes").LinhaOrdemCompra[]>().notNull(),
  criadoPor: text("criado_por"), createdAt: timestamp("created_at").defaultNow().notNull(),
  freteConfirmado: boolean("frete_confirmado").default(false).notNull(),
  freteModo: varchar("frete_modo", { length: 16 }).default("valor_total").notNull(), freteValorInformado: decimal("frete_valor_informado", { precision: 18, scale: 4 }),
  pesoPrevistoKg: decimal("peso_previsto_kg", { precision: 18, scale: 3 }),
  volumePrevistoM3: decimal("volume_previsto_m3", { precision: 18, scale: 3 }),
  excluidaEm: timestamp("excluida_em"),
  excluidaPor: text("excluida_por"),
  logisticaRevisao: integer("logistica_revisao").default(0).notNull(),
}, t => ({ cotacaoIdx: index("compras_ordens_cotacao_idx").on(t.cotacaoId) }));
export const comprasOrdemNfs = pgTable("compras_ordem_nfs", {
  id: serial("id").primaryKey(), ordemId: integer("ordem_id").notNull().references(() => comprasOrdens.id, { onDelete: "restrict" }),
  importacaoId: integer("importacao_id").notNull().references(() => nfCompraImportacoes.id, { onDelete: "restrict" }),
  criadoPor: text("criado_por"), createdAt: timestamp("created_at").defaultNow().notNull(),
  logisticaSnapshot: jsonb("logistica_snapshot").$type<import("../shared/compras-frete").FreteCompraSnapshot>(),
}, t => ({ nfUq: uniqueIndex("compras_ordem_nfs_nf_uq").on(t.importacaoId) }));
export const comprasCompradores = pgTable("compras_compradores", {
  id: integer("id").primaryKey(),
  dados: jsonb("dados").$type<{ empresa: { nome: string; documento: string; inscricaoEstadual: string }; pessoa: { nome: string; documento: string; inscricaoEstadual: string }; endereco: string; emailNf: string }>().notNull(),
  atualizadoPor: text("atualizado_por"), updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
export const comprasLogisticaHistorico = pgTable("compras_logistica_historico", {
  id: serial("id").primaryKey(), ordemId: integer("ordem_id").notNull().references(() => comprasOrdens.id, { onDelete: "restrict" }),
  revisao: integer("revisao").notNull(),
  dados: jsonb("dados").$type<{ frete: number; freteConfirmado: boolean; pesoPrevistoKg: number | null; volumePrevistoM3?: number | null; transportadora: string; numeroColeta: string; freteModo: string; freteValorInformado: number | null }>().notNull(),
  criadoPor: text("criado_por"), createdAt: timestamp("created_at").defaultNow().notNull(),
}, t => ({ revisaoUq: uniqueIndex("compras_logistica_ordem_revisao_uq").on(t.ordemId, t.revisao) }));
export const comprasOrdemHistorico = pgTable("compras_ordem_historico", {
  id: serial("id").primaryKey(), ordemId: integer("ordem_id").notNull().references(() => comprasOrdens.id, { onDelete: "restrict" }),
  evento: varchar("evento", { length: 32 }).notNull(), antes: jsonb("antes").$type<Record<string, unknown> | null>(),
  depois: jsonb("depois").$type<Record<string, unknown>>().notNull(), motivo: text("motivo"),
  criadoPor: text("criado_por"), nomeUsuario: varchar("nome_usuario", { length: 256 }), createdAt: timestamp("created_at").defaultNow().notNull(),
}, t => ({ ordemIdx: index("compras_ordem_historico_ordem_idx").on(t.ordemId, t.createdAt) }));
export const comprasOrdemRecebimentos = pgTable("compras_ordem_recebimentos", {
  id: serial("id").primaryKey(), ordemId: integer("ordem_id").notNull().references(() => comprasOrdens.id, { onDelete: "restrict" }),
  dataRecebimento: varchar("data_recebimento", { length: 10 }).notNull(),
  itens: jsonb("itens").$type<Array<{ itemId: number; descricao: string; codigo: string | null; unidade: string; quantidadePedida: number; quantidadeRecebida: number; quantidadeRecusada: number }>>().notNull(),
  observacoes: text("observacoes").notNull(), recebidoPor: text("recebido_por"), nomeRecebedor: varchar("nome_recebedor", { length: 256 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, t => ({ ordemIdx: index("compras_ordem_recebimentos_ordem_idx").on(t.ordemId, t.dataRecebimento) }));
export const comprasPoliticas = pgTable("compras_politicas", {
  id: integer("id").primaryKey(), limiteAprovacao: decimal("limite_aprovacao", { precision: 18, scale: 2 }),
  atualizadoPor: text("atualizado_por"), updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
