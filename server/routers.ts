import { integrarFornecedorDocumento } from "./services/fornecedorDocumentos";
import { z } from "zod";
import { transportadorasRouter, cotacoesFreteRouter, cteRouter } from "./routers/logistica";
import { acoesCorretivasRouter, metasRetrabalhoRouter, planosAcaoRouter, alertasRouter, desempenhoColaboradorRouter } from "./routers/qualidade";
import { metasRouter } from "./routers/metas";
import { financeiroRouter } from "./routers/financeiro";
import { marketingFinanceiroRouter } from "./routers/marketingFinanceiro";
import { observacoesFinanceirasRouter } from "./routers/observacoesFinanceiras";
import { bibliotecaArquivosRouter } from "./routers/bibliotecaArquivos";
import { performanceRouter } from "./routers/performance";
import { performanceAbcRouter } from "./routers/performanceAbc";
import { auditoriaRouter } from "./routers/auditoria";
import { cargosRouter } from "./routers/cargos";
import { curriculosRouter } from "./routers/curriculos";
import { pcpRouter } from "./routers/pcp";
import { desempenhoColabMensalRouter } from "./routers/desempenhoColabMensal";
import { treinamentoRouter } from "./routers/treinamento";
import { empacotamentoRouter } from "./routers/empacotamento";
import { metaProdutosRouter } from "./routers/metaProdutos";
import { produtosRouter } from "./routers/produtos";
import { propostasRouter } from "./routers/propostas";
import { performanceComercialRouter } from "./routers/performanceComercial";
import { retencaoClientesNovosRouter } from "./routers/retencaoClientesNovos";
import { whatsappImagemRouter } from "./routers/whatsappImagem";
import { guiaFornecedoresRouter } from "./routers/guiaFornecedores";
import { midiasBibliotecaRouter } from "./routers/midiasBiblioteca";
import { insightsComerciaisRouter } from "./routers/insightsComerciais";
import { analiseGeograficaRouter } from "./routers/analiseGeografica";
import { metricasRouter } from "./routers/metricas";
import { crmRouter } from "./routers/crm";
import { crmReferralsRouter } from "./routers/crmReferrals";
import { leadsCnpjRouter } from "./routers/leadsCnpj";
import { perfilClientesCnpjRouter } from "./routers/perfilClientesCnpj";
import { planosAcaoComercialRouter } from "./routers/planosAcaoComercial";
import { campanhasWhatsappRouter } from "./routers/campanhasWhatsapp";
import { cotacoesExternasRouter } from "./routers/cotacoesExternas";
import { radarMercadoRouter } from "./routers/radarMercado";
import { precificacaoRouter } from "./routers/precificacao";
import { custoLedRouter } from "./routers/custoLed";
import { perfilEstoqueRouter } from "./routers/perfilEstoque";
import { adminRouter } from "./routers/admin";
import { nfCompraRouter } from "./routers/nfCompra";
import { comprasRouter } from "./routers/compras";
import { systemRouter } from "./_core/systemRouter";
import { protectedProcedure, publicProcedure, requireRole, router } from "./_core/trpc";
import { auth } from "./_core/auth";
import { fromNodeHeaders } from "better-auth/node";
import { invokeLLM } from "./_core/llm";
import { TRPCError } from "@trpc/server";
import { extrairDadosNfePdf } from "./services/nfeParser";
import { obterImpactoHistoricoTabela } from "./services/priceTableImpact";
import { obterAnaliseReceitaTabela } from "./services/priceTableRevenueAnalysis";
import { listarMateriasPrimasEspelhadas, listarProdutosEspelhados } from "./services/mubisysEspelho";
import type { TrpcContext } from "./_core/context";
import { APP_ROLES, PAGE_KEYS, user as userTable, priceTableBlockPairs, priceTableAffiliations, priceTableAffiliationHistory, priceTableModelMappings, estudioKits, produtos } from "../drizzle/schema";
import { asc, eq, and, isNull, or, count as sqlCount } from "drizzle-orm";
import { getDb } from "./db/db";
import { ehMateriaProdutividade } from "../shared/produtividade-solda";
import { hasDefaultPagePermission } from "../shared/page-permissions";
import {
  getAllRolePermissions, setRolePermission, getPermissionsForRole,
  getFinanceiros, getFinanceiroByMesAno, upsertFinanceiro,
} from "./db/db";
import {
  getErrorLibrary,
  getErrorByCode,
  listRetrabalhos,
  getRetrabalhosAll,
  createRetrabalho,
  createBatchRetrabalhos,
  updateRetrabalho,
  deleteRetrabalho,
  getRetrabalhosById,
  getKpis, getBySetor, getByCategoria, getByCodigoErro, getByResponsavel, getEvolucaoMensal, getReincidencia,
  getDistinctValues,
  getFaturamento,
  upsertFaturamento,
  updateErrorCorrection,
  updateErrorItem,
  createErrorLibraryItem,
  deleteErrorLibraryItem,
  listKnowledge, getKnowledgeById, createKnowledge, updateKnowledge, deleteKnowledge,
  listSuppliers, getSupplierById, createSupplier, updateSupplier, deleteSupplier,
  updateSupplierNfe,
  listRoutines, createRoutine, updateRoutine, deleteRoutine, listPendingRoutines, markRoutineDone,
  listRegulations, getRegulationById, createRegulation, updateRegulation, deleteRegulation,
  listPops, getPopById, createPop, updatePop, deletePop,
  listPriceTableSections, updatePriceTableSection, getPriceTableMeta, listPriceTableHistory,
  getPriceTableMinimums, savePriceTableMinimums,
  addPriceTableSection, deletePriceTableSection, criarTabelaUnificada2027,
  listKnowledgeComments, createKnowledgeComment, deleteKnowledgeComment,
  insertAuditLog,
  listKnowledgeSuggestions, createKnowledgeSuggestion, updateKnowledgeSuggestion, deleteKnowledgeSuggestion,
  listArquivosBibliotecaComConteudo,
} from "./db/db";
import { PAGINA_CONFIG_VALORES_MINIMOS } from "../shared/price-table";

async function countUsers(): Promise<number> {
  const db = await getDb();
  if (!db) return 0;
  const [row] = await db.select({ n: sqlCount() }).from(userTable);
  return row?.n ?? 0;
}

function assertAdminOrMaster(ctx: TrpcContext): void {
  if (!ctx.user || (ctx.user.role !== "admin" && ctx.user.role !== "master")) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Apenas Admin ou Master podem gerenciar usuários." });
  }
}

// E-mail sintético (nunca usado pra comunicação) pra usuários sem e-mail
// real (roles producao/empacotamento) — o Better Auth exige `email` único
// no core mesmo com o plugin `username` habilitado.
function slugifyName(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/^\.+|\.+$/g, "");
  return slug || "usuario";
}

const filterSchema = z.object({
  mes: z.string().optional(),
  setor: z.string().optional(),
  tipo: z.string().optional(),
  responsavel: z.string().optional(),
  classe: z.string().optional(),
  dataInicio: z.date().optional(),
  dataFim: z.date().optional(),
  search: z.string().optional(),
  tipoRegistro: z.enum(["retrabalho", "cnq"]).optional(),
});

const valorMinimoItemSchema = z.object({
  id: z.string().trim().min(1).max(100),
  servico: z.string().trim().min(1).max(120),
  valor: z.number().finite().min(0).max(99_999_999),
  observacoes: z.array(z.string().trim().min(1).max(500)).max(10),
});

const valoresMinimosSchema = z.object({
  items: z.array(valorMinimoItemSchema).min(1).max(50),
}).superRefine(({ items }, ctx) => {
  if (new Set(items.map(item => item.id)).size !== items.length) {
    ctx.addIssue({ code: "custom", path: ["items"], message: "Os itens precisam ter identificadores únicos." });
  }
});

const MAX_NFE_PDF_BYTES = 32 * 1024 * 1024;
const UPLOADTHING_DOMAINS = ["ufs.sh", "utfs.io", "uploadthing.com"];
const NFE_REDIRECT_DOMAINS = [...UPLOADTHING_DOMAINS, "amazonaws.com", "cloudfront.net"];

function hostInDomains(host: string, domains: string[]) {
  const normalizedHost = host.toLowerCase();
  return domains.some(domain => normalizedHost === domain || normalizedHost.endsWith("." + domain));
}

function uploadThingUrlMatchesKey(rawUrl: string, key: string) {
  try {
    const url = new URL(rawUrl);
    const parts = url.pathname.split("/").filter(Boolean);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      hostInDomains(url.hostname, UPLOADTHING_DOMAINS) &&
      parts.length === 2 &&
      parts[0] === "f" &&
      decodeURIComponent(parts[1]) === key
    );
  } catch {
    return false;
  }
}

async function baixarPdfNfe(arquivoUrl: string, arquivoKey: string): Promise<Buffer> {
  if (!uploadThingUrlMatchesKey(arquivoUrl, arquivoKey)) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "O arquivo precisa ser um PDF do UploadThing válido.",
    });
  }

  try {
    let url = new URL(arquivoUrl);
    let response: Response;
    for (let redirects = 0; ; redirects++) {
      response = await fetch(url, {
        redirect: "manual",
        signal: AbortSignal.timeout(30_000),
      });
      if (response.status < 300 || response.status >= 400) break;

      const location = response.headers.get("location");
      if (!location || redirects >= 4) {
        throw new TRPCError({
          code: "BAD_GATEWAY",
          message: "Não foi possível baixar o PDF da NF-e.",
        });
      }
      const nextUrl = new URL(location, url);
      if (
        nextUrl.protocol !== "https:" ||
        nextUrl.username ||
        nextUrl.password ||
        nextUrl.port ||
        !hostInDomains(nextUrl.hostname, NFE_REDIRECT_DOMAINS)
      ) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "O link do PDF da NF-e não é válido.",
        });
      }
      url = nextUrl;
    }

    if (!response.ok || !response.body) {
      throw new TRPCError({
        code: "BAD_GATEWAY",
        message: "Não foi possível baixar o PDF da NF-e.",
      });
    }

    const declaredSize = Number(response.headers.get("content-length"));
    if (Number.isFinite(declaredSize) && declaredSize > MAX_NFE_PDF_BYTES) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "O PDF da NF-e não pode ultrapassar 32 MB.",
      });
    }

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_NFE_PDF_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "O PDF da NF-e não pode ultrapassar 32 MB.",
        });
      }
      chunks.push(value);
    }

    const buffer = Buffer.concat(chunks);
    if (!buffer.subarray(0, 1024).toString("latin1").includes("%PDF-")) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "O arquivo enviado não é um PDF válido.",
      });
    }
    return buffer;
  } catch (error) {
    if (error instanceof TRPCError) throw error;
    throw new TRPCError({
      code: "BAD_GATEWAY",
      message: "Não foi possível baixar o PDF da NF-e.",
    });
  }
}

const fornecedorNfeUploadSchema = z.object({
  id: z.number().int().positive(),
  nfeCnpj: z.string().trim().max(32).nullable(),
  nfeRazaoSocial: z.string().trim().max(256).nullable(),
  nfeNomeFantasia: z.string().trim().max(256).nullable(),
  nfeNumero: z.string().trim().max(64).nullable(),
  nfeSerie: z.string().trim().max(32).nullable(),
  nfeChaveAcesso: z.string().trim().max(64).nullable(),
  nfeArquivoNome: z.string().trim().min(1).max(256),
  nfeArquivoKey: z.string().trim().min(1).max(256),
  nfeArquivoUrl: z.string().url().max(512),
  nfeUltimaAtualizacao: z.string().datetime({ offset: true }).nullable().optional(),
}).superRefine((input, ctx) => {
  if (!uploadThingUrlMatchesKey(input.nfeArquivoUrl, input.nfeArquivoKey)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["nfeArquivoUrl"],
      message: "O arquivo precisa estar armazenado no UploadThing.",
    });
  }
});

export const appRouter = router({
  system: systemRouter,
  // Painel "Status de Sincronização ERP" (cache de OS dos últimos 30 dias + logs)
  admin: adminRouter,
  pcp: pcpRouter,
  // Auditoria do custo de matérias-primas por nota fiscal de compra.
  nfCompra: nfCompraRouter,
  compras: comprasRouter,

  // ─── Error Library ──────────────────────────────────────────────────────
  errorLibrary: router({
    list: publicProcedure.query(() => getErrorLibrary()),
    byCode: publicProcedure.input(z.object({ code: z.string() })).query(({ input }) => getErrorByCode(input.code)),
    updateCorrection: protectedProcedure
      .input(z.object({ code: z.string(), correction: z.string().min(1) }))
      .mutation(({ input }) => updateErrorCorrection(input.code, input.correction)),
    create: protectedProcedure
      .input(z.object({
        code: z.string().min(1),
        category: z.string().min(1),
        description: z.string().min(1),
        correction: z.string().min(1),
        tipoRegistro: z.enum(["retrabalho", "cnq"]).default("retrabalho"),
      }))
      .mutation(({ input }) => createErrorLibraryItem(input as any)),
    updateItem: protectedProcedure
      .input(z.object({
        code: z.string(),
        description: z.string().min(1).optional(),
        correction: z.string().min(1).optional(),
      }))
      .mutation(({ input }) => updateErrorItem(input.code, { description: input.description, correction: input.correction })),
    uploadImage: protectedProcedure
      .input(z.object({
        code: z.string(),
        fileName: z.string(),
        url: z.string().url(),
        key: z.string().min(1),
        mimeType: z.string().default("image/jpeg"),
      }))
      .mutation(async ({ input }) => {
        await updateErrorItem(input.code, { imageUrl: input.url, imageKey: input.key } as any);
        return { url: input.url, key: input.key };
      }),
    removeImage: protectedProcedure
      .input(z.object({ code: z.string() }))
      .mutation(async ({ input }) => {
        await updateErrorItem(input.code, { imageUrl: null, imageKey: null } as any);
        return { success: true };
      }),
    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(({ input }) => deleteErrorLibraryItem(input.id)),
  }),
  faturamento: router({
    list: publicProcedure.query(() => getFaturamento()),
    upsert: publicProcedure
      .input(z.object({ mes: z.string(), ano: z.number(), valorFaturado: z.number(), totalPedidos: z.number() }))
      .mutation(({ input }) => upsertFaturamento(input.mes, input.ano, input.valorFaturado, input.totalPedidos)),
  }),

  financeiros: router({
    list: publicProcedure.query(() => getFinanceiros()),
    byMesAno: publicProcedure
      .input(z.object({ mes: z.number(), ano: z.number() }))
      .query(({ input }) => getFinanceiroByMesAno(input.mes, input.ano)),
    upsert: protectedProcedure
      .input(z.object({
        mes: z.number(),
        ano: z.number(),
        receitaBruta: z.number().optional(),
        receitaOperacional: z.number().optional(),
        receitaFinanceira: z.number().optional(),
        despesasTotal: z.number().optional(),
        despesasFixas: z.number().optional(),
        despesasVariaveis: z.number().optional(),
        despesasPessoal: z.number().optional(),
        despesasFinanceiras: z.number().optional(),
        despesasImpostos: z.number().optional(),
        lucroGruto: z.number().optional(),
        lucroOperacional: z.number().optional(),
        lucroLiquido: z.number().optional(),
        entradas: z.number().optional(),
        saidas: z.number().optional(),
        saldoMes: z.number().optional(),
        observacoes: z.string().optional(),
      }))
      .mutation(({ input }) => upsertFinanceiro(input)),
  }),

  // ─── Retrabalhos ────────────────────────────────────────────────────────
  retrabalhos: router({
    list: publicProcedure
      .input(z.object({ filter: filterSchema.optional(), page: z.number().default(1), pageSize: z.number().default(50) }))
      .query(({ input }) => listRetrabalhos(input.filter ?? {}, input.page, input.pageSize)),

    all: publicProcedure
      .input(filterSchema.optional())
      .query(({ input }) => getRetrabalhosAll(input ?? {})),

    byId: publicProcedure
      .input(z.object({ id: z.number() }))
      .query(({ input }) => getRetrabalhosById(input.id)),

    create: protectedProcedure
      .input(z.object({
        titulo: z.string().optional().nullable(),
        osRetrabalhada: z.string().optional().nullable(), // Opcional para CNQ
        osOriginal: z.string().optional().nullable(), // Opcional para CNQ
        data: z.date(),
        setor: z.string(),
        tipo: z.enum(["INTERNO", "EXTERNO"]),
        custo: z.string().default("0"),
        frete: z.string().default("0"),
        total: z.string().default("0"),
        codigoErro: z.string().optional().nullable(),
        responsavel: z.string().min(1, "Responsável é obrigatório"),
        tipoResponsavel: z.enum(["operador", "gestor"]).default("operador"),
        descricao: z.string().optional().nullable(),
        classe: z.enum(["EVITÁVEL", "INEVITÁVEL"]),
        horasImpacto: z.union([z.number(), z.string()]).optional().nullable().transform(v => v != null ? String(v) : null),
        mes: z.string().optional().nullable(),
        tipoRegistro: z.enum(["retrabalho", "cnq"]).default("retrabalho"),
      }))
      .mutation(async ({ input, ctx }) => {
        const result = await createRetrabalho(input);
        // Registrar evento de auditoria (fire-and-forget)
        const newId = (result as { id?: number })?.id ?? null;
        insertAuditLog({
          retrabalhoId: newId,
          osRetrabalhada: input.osRetrabalhada,
          osOriginal: input.osOriginal,
          acao: "CRIACAO",
          usuarioId: ctx.user?.id ?? null,
          usuarioNome: ctx.user?.name ?? null,
          usuarioRole: ctx.user?.role ?? null,
          detalhes: { input },
        }).catch(() => {});
        return result;
      }),

    createBatch: protectedProcedure
      .input(z.object({
        titulo: z.string().optional().nullable(),
        osRetrabalhada: z.string().optional().nullable(), // Opcional para CNQ
        osOriginal: z.string().optional().nullable(), // Opcional para CNQ
        data: z.date(),
        setor: z.string(),
        tipo: z.enum(["INTERNO", "EXTERNO"]),
        custo: z.string().default("0"),
        frete: z.string().default("0"),
        total: z.string().default("0"),
        responsavel: z.string().min(1, "Responsável é obrigatório"),
        tipoResponsavel: z.enum(["operador", "gestor"]).default("operador"),
        descricao: z.string().optional().nullable(),
        classe: z.enum(["EVITÁVEL", "INEVITÁVEL"]),
        horasImpacto: z.union([z.number(), z.string()]).optional().nullable().transform(v => v != null ? String(v) : null),
        mes: z.string().optional().nullable(),
        tipoRegistro: z.enum(["retrabalho", "cnq"]).default("retrabalho"),
        errorIds: z.array(z.number()).min(1, "Selecione pelo menos um erro"),
      }))
      .mutation(async ({ input, ctx }) => {
        const { errorIds, ...baseData } = input;
        const results = await createBatchRetrabalhos(baseData, errorIds);
        results.forEach((result, idx) => {
          const newId = (result as { id?: number })?.id ?? null;
          insertAuditLog({
            retrabalhoId: newId,
            osRetrabalhada: input.osRetrabalhada,
            osOriginal: input.osOriginal,
            acao: "CRIACAO",
            usuarioId: ctx.user?.id ?? null,
            usuarioNome: ctx.user?.name ?? null,
            usuarioRole: ctx.user?.role ?? null,
            detalhes: { batchIndex: idx, totalBatch: errorIds.length },
          }).catch(() => {});
        });
        return { success: true, count: results.length, results };
      }),

    update: protectedProcedure
      .input(z.object({
        id: z.number(),
        data: z.object({
          titulo: z.string().optional().nullable(),
          osRetrabalhada: z.string().optional(),
          osOriginal: z.string().optional(),
          data: z.date().optional(),
          setor: z.string().optional(),
          tipo: z.enum(["INTERNO", "EXTERNO"]).optional(),
          custo: z.string().optional(),
          frete: z.string().optional(),
          total: z.string().optional(),
          codigoErro: z.string().optional().nullable(),
          responsavel: z.string().optional().nullable(),
          tipoResponsavel: z.enum(["operador", "gestor"]).optional(),
          descricao: z.string().optional().nullable(),
          classe: z.enum(["EVITÁVEL", "INEVITÁVEL"]).optional(),
          horasImpacto: z.union([z.number(), z.string()]).optional().nullable().transform(v => v != null ? String(v) : null),
          mes: z.string().optional().nullable(),
          tipoRegistro: z.enum(["retrabalho", "cnq"]).optional(),
        }),
      }))
      .mutation(async ({ input, ctx }) => {
        // Buscar dados atuais antes de editar para registrar o diff
        const before = await getRetrabalhosById(input.id);
        const result = await updateRetrabalho(input.id, input.data);
        // Registrar evento de auditoria (fire-and-forget)
        insertAuditLog({
          retrabalhoId: input.id,
          osRetrabalhada: before?.osRetrabalhada ?? null,
          osOriginal: before?.osOriginal ?? null,
          acao: "EDICAO",
          usuarioId: ctx.user?.id ?? null,
          usuarioNome: ctx.user?.name ?? null,
          usuarioRole: ctx.user?.role ?? null,
          detalhes: { antes: before, alteracoes: input.data },
        }).catch(() => {});
        return result;
      }),

    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input, ctx }) => {
        // Buscar dados antes de excluir para preservar na auditoria
        const before = await getRetrabalhosById(input.id);
        const result = await deleteRetrabalho(input.id);
        // Registrar evento de auditoria (fire-and-forget)
        insertAuditLog({
          retrabalhoId: input.id,
          osRetrabalhada: before?.osRetrabalhada ?? null,
          osOriginal: before?.osOriginal ?? null,
          acao: "EXCLUSAO",
          usuarioId: ctx.user?.id ?? null,
          usuarioNome: ctx.user?.name ?? null,
          usuarioRole: ctx.user?.role ?? null,
          detalhes: { registroExcluido: before },
        }).catch(() => {});
        return result;
      }),
  }),

  // ─── Dashboard / KPIs ───────────────────────────────────────────────────
  dashboard: router({
    kpis: publicProcedure.input(filterSchema.optional()).query(({ input }) => getKpis(input ?? {})),
    bySetor: publicProcedure.input(filterSchema.optional()).query(({ input }) => getBySetor(input ?? {})),
    byCategoria: publicProcedure.input(filterSchema.optional()).query(({ input }) => getByCategoria(input ?? {})),
    byCodigoErro: publicProcedure.input(filterSchema.optional()).query(({ input }) => getByCodigoErro(input ?? {})),
    byResponsavel: publicProcedure.input(filterSchema.optional()).query(({ input }) => getByResponsavel(input ?? {})),
    evolucaoMensal: publicProcedure.query(() => getEvolucaoMensal()),
    evolucaoMensalCnq: publicProcedure.query(() => getEvolucaoMensal("cnq")),
    evolucaoMensalRetrabalho: publicProcedure.query(() => getEvolucaoMensal("retrabalho")),
    kpisCnq: publicProcedure.input(filterSchema.optional()).query(({ input }) => getKpis({ ...(input ?? {}), tipoRegistro: "cnq" })),
    reincidencia: publicProcedure.input(filterSchema.optional()).query(({ input }) => getReincidencia(input ?? {})),
    distinctValues: publicProcedure.query(() => getDistinctValues()),
    retrabalhosDodia: publicProcedure.query(async () => {
      const agora = new Date();
      const hojeInicio = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate(), 0, 0, 0, 0);
      const hojeFim = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate(), 23, 59, 59, 999);
      const ontemInicio = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - 1, 0, 0, 0, 0);
      const ontemFim = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - 1, 23, 59, 59, 999);
      const [hoje, ontem] = await Promise.all([
        getRetrabalhosAll({ dataInicio: hojeInicio, dataFim: hojeFim }),
        getRetrabalhosAll({ dataInicio: ontemInicio, dataFim: ontemFim }),
      ]);
      return {
        hoje,
        ontem,
        dataHoje: hojeInicio.toISOString(),
        dataOntem: ontemInicio.toISOString(),
      };
    }),
  }),

  // ─── Insights LLM ───────────────────────────────────────────────────────
  insights: router({
    generate: publicProcedure
      .input(filterSchema.optional())
      .mutation(async ({ input }) => {
        const [kpis, bySetor, byErro, byResp, evolucao, reincidencia, allRetrabalhos] = await Promise.all([
          getKpis(input ?? {}),
          getBySetor(input ?? {}),
          getByCodigoErro(input ?? {}),
          getByResponsavel(input ?? {}),
          getEvolucaoMensal(),
          getReincidencia(input ?? {}),
          getRetrabalhosAll(input ?? {}),
        ]);

        // Extrair descrições do ocorrido não vazias para enriquecer o contexto da IA
        const descricoes = allRetrabalhos
          .filter(r => r.descricao && r.descricao.trim().length > 10)
          .slice(0, 30) // limitar para não exceder tokens
          .map(r => `- [${r.setor}/${r.codigoErro ?? "sem código"}] ${r.descricao?.trim()}`);

        const context = `
Você é um especialista em qualidade industrial e gestão de produção de letreiros.
Analise os dados de retrabalho abaixo e gere insights práticos e acionáveis.

## KPIs Gerais
- Total de retrabalhos: ${kpis?.total}
- Custo total: R$ ${kpis?.custoTotal?.toFixed(2)}
- Custo médio por retrabalho: R$ ${kpis?.custoMedio?.toFixed(2)}
- Evitáveis: ${kpis?.evitavel} (${kpis?.pctEvitavel}%)
- Inevitáveis: ${kpis?.inevitavel} (${kpis?.pctInevitavel}%)

## Retrabalhos por Setor
${bySetor.map(s => `- ${s.setor}: ${s.count} ocorrências, R$ ${Number(s.custo).toFixed(2)}`).join("\n")}

## Erros Mais Frequentes
${byErro.slice(0, 10).map(e => `- ${e.codigoErro}: ${e.count} ocorrências, R$ ${Number(e.custo).toFixed(2)}`).join("\n")}

## Responsáveis com Mais Retrabalhos
${byResp.slice(0, 8).map(r => `- ${r.responsavel ?? "Sem responsável"}: ${r.count} ocorrências, R$ ${Number(r.custo).toFixed(2)}`).join("\n")}

## Evolução Mensal
${evolucao.map(m => `- ${m.mes}: ${m.count} retrabalhos, R$ ${Number(m.custo).toFixed(2)}, Evitáveis: ${m.evitavel}, Inevitáveis: ${m.inevitavel}`).join("\n")}

## Erros com Reincidência (≥2 ocorrências)
${reincidencia.slice(0, 10).map(r => `- ${r.codigoErro} (${r.setor}): ${r.count} reincidências, R$ ${Number(r.custo).toFixed(2)}, Responsáveis: ${r.responsaveis}`).join("\n")}
${descricoes.length > 0 ? `
## Descrições do Ocorrido (relatos reais dos operadores)
${descricoes.join("\n")}
` : ""}
`;

        const response = await invokeLLM({
          messages: [
            { role: "system", content: context },
            {
              role: "user",
              content: `Com base nesses dados de retrabalho de uma fábrica de letreiros, gere:

1. **Diagnóstico Geral** (2-3 parágrafos): análise crítica dos padrões identificados
2. **Top 3 Problemas Críticos**: os problemas mais urgentes com impacto financeiro
3. **Análise por Setor**: quais setores precisam de atenção imediata e por quê
4. **Padrões de Reincidência**: erros que se repetem e indicam falha de processo
5. **Análise das Descrições do Ocorrido**: se houver relatos dos operadores, identifique padrões nas causas raiz descritas, linguagem recorrente e situações que indicam falhas de processo ou treinamento
6. **Plano de Ação Prioritário**: 5 ações concretas e implementáveis imediatamente
7. **Metas Sugeridas**: indicadores e metas para os próximos 3 meses

Seja direto, técnico e prático. Use dados específicos dos números fornecidos. Quando houver relatos dos operadores, cite-os diretamente para embasar suas recomendações.`,
            },
          ],
        });

        return { content: response.choices[0]?.message?.content ?? "Não foi possível gerar insights." };
      }),
  }),

  // ─── OPERAÇÕES: Base de Conhecimento ────────────────────────────────────
  knowledge: router({
    list: publicProcedure
      .input(z.object({ search: z.string().optional(), category: z.string().optional() }).optional())
      .query(({ input }) => listKnowledge(input?.search, input?.category)),
    byId: publicProcedure.input(z.object({ id: z.number() })).query(({ input }) => getKnowledgeById(input.id)),
    create: protectedProcedure
      .input(z.object({ title: z.string(), content: z.string(), category: z.string(), subcategory: z.string().optional().nullable(), keywords: z.string().optional().nullable() }))
      .mutation(({ input }) => createKnowledge(input)),
    update: protectedProcedure
      .input(z.object({ id: z.number(), data: z.object({ title: z.string().optional(), content: z.string().optional(), category: z.string().optional(), subcategory: z.string().optional().nullable(), keywords: z.string().optional().nullable() }) }))
      .mutation(({ input }) => updateKnowledge(input.id, input.data)),
     delete: protectedProcedure.input(z.object({ id: z.number() })).mutation(({ input }) => deleteKnowledge(input.id)),
    askAI: protectedProcedure
      .input(z.object({ question: z.string() }))
      .mutation(async ({ input, ctx }) => {
        // 1) Buscar fontes internas: knowledge, erros, POPs e arquivos da biblioteca
        const [allKnowledge, allErrors, allPops, allArquivos] = await Promise.all([
          listKnowledge(input.question),
          getErrorLibrary(),
          listPops(),
          listArquivosBibliotecaComConteudo(),
        ]);

        // Filtrar por relevância simples (contém palavras da pergunta)
        const words = input.question.toLowerCase().split(/\s+/).filter(w => w.length > 3);
        const matchScore = (text: string) => words.filter(w => text.toLowerCase().includes(w)).length;

        const topKnowledge = allKnowledge
          .map(k => ({ ...k, score: matchScore(k.title + " " + k.content) }))
          .filter(k => k.score > 0)
          .sort((a, b) => b.score - a.score)
          .slice(0, 3);

        const topErrors = allErrors
          .map((e: any) => ({ ...e, score: matchScore((e.code ?? "") + " " + (e.description ?? "") + " " + (e.correction ?? "")) }))
          .filter((e: any) => e.score > 0)
          .sort((a: any, b: any) => b.score - a.score)
          .slice(0, 3);

        const topPops = allPops
          .map((p: any) => ({ ...p, score: matchScore((p.title ?? "") + " " + (p.steps ?? "") + " " + (p.objective ?? "")) }))
          .filter((p: any) => p.score > 0)
          .sort((a: any, b: any) => b.score - a.score)
          .slice(0, 2);

        // Filtrar arquivos da biblioteca com conteúdo extraído e relevância
        const topArquivos = allArquivos
          .filter((a: any) => a.conteudoExtraido && a.conteudoExtraido.trim().length > 0)
          .map((a: any) => ({
            ...a,
            score: matchScore(
              (a.nome ?? "") + " " +
              (a.descricao ?? "") + " " +
              (a.tags ?? "") + " " +
              (a.categoria ?? "") + " " +
              (a.conteudoExtraido ?? "")
            ),
          }))
          .filter((a: any) => a.score > 0)
          .sort((a: any, b: any) => b.score - a.score)
          .slice(0, 3);

        const hasInternalContent = topKnowledge.length > 0 || topErrors.length > 0 || topPops.length > 0 || topArquivos.length > 0;

        // 2) Montar contexto interno para o Gemini
        let contextText = "";
        if (topKnowledge.length > 0) {
          contextText += "\n## Artigos da Base de Conhecimento\n";
          topKnowledge.forEach(k => { contextText += `### ${k.title}\n${k.content}\n\n`; });
        }
        if (topErrors.length > 0) {
          contextText += "\n## Erros Documentados\n";
          topErrors.forEach((e: any) => { contextText += `- **${e.code}** ${e.description}: ${e.correction}\n`; });
        }
        if (topPops.length > 0) {
          contextText += "\n## Procedimentos Operacionais (POPs)\n";
          topPops.forEach((p: any) => { contextText += `### ${p.title}\n${p.steps}\n\n`; });
        }
        if (topArquivos.length > 0) {
          contextText += "\n## Documentos da Biblioteca de Arquivos\n";
          topArquivos.forEach((a: any) => {
            const excerptSize = 1500;
            const excerpt = (a.conteudoExtraido as string).slice(0, excerptSize);
            contextText += `### ${a.nome} (${a.categoria}${a.subcategoria ? " > " + a.subcategoria : ""})\n${excerpt}\n\n`;
          });
        }

        // 3) Chamar LLM
        const { invokeLLM } = await import("./_core/llm");
        const systemPrompt = hasInternalContent
          ? `Você é um assistente especialista nos processos internos da empresa Letreiros Express. Use o contexto interno fornecido como base principal para responder. Se o contexto não for suficiente, complemente com seu conhecimento geral. Seja objetivo e prático. Responda em no máximo 3 parágrafos curtos.`
          : `Você é um assistente especialista em processos industriais e produção de letreiros. A pergunta não possui informações na base interna da empresa. Responda com base no seu conhecimento geral de forma objetiva e prática. Deixe claro que esta é uma resposta geral, não baseada em dados internos da empresa. Responda em no máximo 3 parágrafos curtos.`;

        const llmResponse = await invokeLLM({
          messages: [{ role: "user", content: `${systemPrompt}\n\n${contextText ? `Contexto interno:\n${contextText}\n\n` : ""}Pergunta: ${input.question}` }],
        });
        const geminiAnswer = (llmResponse.choices?.[0]?.message?.content as string) ?? "";

        return {
          internalSources: {
            hasContent: hasInternalContent,
            knowledge: topKnowledge.map(k => ({ id: k.id, title: k.title, category: k.category, excerpt: k.content.slice(0, 300) })),
            errors: topErrors.map((e: any) => ({ code: e.code, description: e.description, correction: e.correction })),
            pops: topPops.map((p: any) => ({ id: p.id, title: p.title, code: p.code })),
            files: topArquivos.map((a: any) => ({ id: a.id, nome: a.nome, categoria: a.categoria, subcategoria: a.subcategoria, fileName: a.fileName, fileUrl: a.fileUrl, conteudoExtraido: a.conteudoExtraido ?? null })),
          },
          geminiAnswer,
          geminiAnswerIsGeneral: !hasInternalContent,
        };
      }),
  }),

  // ─── SUGESTÕES DE INCORPORAÇÃO NA BASE DE CONHECIMENTO ──────────────────
  knowledgeSuggestions: router({
    list: protectedProcedure
      .input(z.object({ status: z.string().optional() }).optional())
      .query(({ input }) => listKnowledgeSuggestions(input?.status)),
    create: protectedProcedure
      .input(z.object({
        pergunta: z.string(),
        conteudoSugerido: z.string(),
        fonte: z.enum(["gemini", "manual"]).default("manual"),
        tituloSugerido: z.string().optional(),
        categoriaSugerida: z.string().optional(),
      }))
      .mutation(({ input, ctx }) => createKnowledgeSuggestion({
        ...input,
        autorId: ctx.user?.id ?? undefined,
        autorNome: ctx.user?.name ?? "Usuário",
      } as any)),
    // Master aprova: cria artigo na base de conhecimento
    approve: protectedProcedure
      .use(requireRole("admin", "master"))
      .input(z.object({
        id: z.number(),
        titulo: z.string(),
        categoria: z.string(),
        conteudo: z.string(),
        observacao: z.string().optional(),
      }))
      .mutation(async ({ input }) => {
        // Criar artigo na base de conhecimento
        await createKnowledge({ title: input.titulo, content: input.conteudo, category: input.categoria });
        // Atualizar status da sugestão
        await updateKnowledgeSuggestion(input.id, {
          status: "aprovado",
          tituloSugerido: input.titulo,
          categoriaSugerida: input.categoria,
          observacaoMaster: input.observacao,
        });
        return { success: true };
      }),
    reject: protectedProcedure
      .use(requireRole("admin", "master"))
      .input(z.object({ id: z.number(), observacao: z.string().optional() }))
      .mutation(async ({ input }) => {
        await updateKnowledgeSuggestion(input.id, { status: "rejeitado", observacaoMaster: input.observacao });
        return { success: true };
      }),
    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(({ input }) => deleteKnowledgeSuggestion(input.id)),
  }),
  // ─── OPERAÇÕES: Fornecedores ─────────────────────────────────────────────
  suppliers: router({
    list: publicProcedure
      .input(z.object({ search: z.string().optional(), category: z.string().optional() }).optional())
      .query(({ input }) => listSuppliers(input?.search, input?.category)),
    byId: publicProcedure.input(z.object({ id: z.number() })).query(({ input }) => getSupplierById(input.id)),
    create: protectedProcedure
      .input(z.object({ name: z.string(), company: z.string().optional().nullable(), category: z.string(), supplies: z.string().optional().nullable(), contact: z.string().optional().nullable(), phone: z.string().optional().nullable(), email: z.string().optional().nullable(), paymentTerms: z.string().optional().nullable(), notes: z.string().optional().nullable() }))
      .mutation(({ input, ctx }) => createSupplier({ ...input, createdByNome: ctx.user.name ?? ctx.user.email ?? "sistema", updatedByNome: ctx.user.name ?? ctx.user.email ?? "sistema" } as any)),
    update: protectedProcedure
      .input(z.object({ id: z.number(), data: z.object({ name: z.string().optional(), company: z.string().optional().nullable(), category: z.string().optional(), supplies: z.string().optional().nullable(), contact: z.string().optional().nullable(), phone: z.string().optional().nullable(), email: z.string().optional().nullable(), paymentTerms: z.string().optional().nullable(), notes: z.string().optional().nullable(), cadastroConcluido: z.boolean().optional(), nfeCnpj: z.string().max(32).optional().nullable(), active: z.enum(["sim", "nao"]).optional() }) }))
      .mutation(({ input, ctx }) => updateSupplier(input.id, { ...input.data, updatedByNome: ctx.user.name ?? ctx.user.email ?? "sistema" } as any)),
    delete: protectedProcedure.input(z.object({ id: z.number() })).mutation(({ input }) => deleteSupplier(input.id)),
    }),

  // ─── OPERAÇÕES: Rotinas ──────────────────────────────────────────────────────────────────
  fornecedorNfe: router({
    upload: protectedProcedure
      .input(fornecedorNfeUploadSchema)
      .mutation(async ({ input }) => {
        const fornecedor = await getSupplierById(input.id);
        if (!fornecedor) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Fornecedor não encontrado.",
          });
        }
        const fornecedorCadastro = await integrarFornecedorDocumento({
          fornecedorId: input.id, cnpj: input.nfeCnpj, nome: input.nfeRazaoSocial || input.nfeNomeFantasia,
          nf: { chave: input.nfeChaveAcesso, numero: input.nfeNumero, serie: input.nfeSerie, origem: "painel_pdf" },
        });
        await updateSupplierNfe(input.id, {
          nfeCnpj: input.nfeCnpj || fornecedor.nfeCnpj,
          nfeRazaoSocial: input.nfeRazaoSocial,
          nfeNomeFantasia: input.nfeNomeFantasia,
          nfeNumero: input.nfeNumero,
          nfeSerie: input.nfeSerie,
          nfeChaveAcesso: input.nfeChaveAcesso,
          nfeArquivoNome: input.nfeArquivoNome,
          nfeArquivoKey: input.nfeArquivoKey,
          nfeArquivoUrl: input.nfeArquivoUrl,
          nfeUltimaAtualizacao: input.nfeUltimaAtualizacao
            ? new Date(input.nfeUltimaAtualizacao)
            : new Date(),
        });
        return { fornecedorCadastro };
      }),
    extrair: protectedProcedure
      .input(z.object({
        id: z.number().int().positive(),
        arquivoUrl: z.string().url().max(512),
        arquivoKey: z.string().trim().min(1).max(256),
      }))
      .mutation(async ({ input }) => {
        if (!(await getSupplierById(input.id))) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Fornecedor não encontrado.",
          });
        }
        const buffer = await baixarPdfNfe(input.arquivoUrl, input.arquivoKey);
        try {
          return await extrairDadosNfePdf(buffer);
        } catch {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Não foi possível ler o texto do PDF da NF-e.",
          });
        }
      }),
  }),

  routines: router({
    list: publicProcedure.query(() => listRoutines()),
    pending: publicProcedure.query(() => listPendingRoutines()),
    create: protectedProcedure
      .input(z.object({
        title: z.string(),
        description: z.string().optional().nullable(),
        frequency: z.enum(["diaria", "semanal", "quinzenal", "mensal", "esporadico"]),
        assignedTo: z.string().optional().nullable(),
        startDate: z.string().optional().nullable(),
        calendarDates: z.string().optional().nullable(),
      }))
      .mutation(({ input }) => createRoutine(input as any)),
    update: protectedProcedure
      .input(z.object({
        id: z.number(),
        data: z.object({
          title: z.string().optional(),
          description: z.string().optional().nullable(),
          frequency: z.enum(["diaria", "semanal", "quinzenal", "mensal", "esporadico"]).optional(),
          assignedTo: z.string().optional().nullable(),
          status: z.enum(["pendente", "em_dia", "atrasada"]).optional(),
          lastDone: z.date().optional().nullable(),
          startDate: z.string().optional().nullable(),
          calendarDates: z.string().optional().nullable(),
          nextDue: z.date().optional().nullable(),
        }),
      }))
      .mutation(({ input }) => updateRoutine(input.id, input.data as any)),
    delete: protectedProcedure.input(z.object({ id: z.number() })).mutation(({ input }) => deleteRoutine(input.id)),
    markDone: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(({ input }) => markRoutineDone(input.id)),
  }),

  // ─── OPERAÇÕES: Regulamentos ─────────────────────────────────────────────────────
  regulations: router({
    list: publicProcedure.input(z.object({ type: z.string().optional() }).optional()).query(({ input }) => listRegulations(input?.type)),
    byId: publicProcedure.input(z.object({ id: z.number() })).query(({ input }) => getRegulationById(input.id)),
    create: protectedProcedure
      .input(z.object({ title: z.string(), type: z.enum(["regulamento", "memorando", "politica", "procedimento"]), content: z.string(), version: z.string().optional().nullable() }))
      .mutation(({ input }) => createRegulation(input as any)),
    update: protectedProcedure
      .input(z.object({ id: z.number(), data: z.object({ title: z.string().optional(), type: z.enum(["regulamento", "memorando", "politica", "procedimento"]).optional(), content: z.string().optional(), version: z.string().optional().nullable(), active: z.enum(["sim", "nao"]).optional() }) }))
      .mutation(({ input }) => updateRegulation(input.id, input.data as any)),
    delete: protectedProcedure.input(z.object({ id: z.number() })).mutation(({ input }) => deleteRegulation(input.id)),
  }),

  // ─── OPERAÇÕES: POPs ─────────────────────────────────────────────────────
  pops: router({
    list: publicProcedure.input(z.object({ sector: z.string().optional() }).optional()).query(({ input }) => listPops(input?.sector)),
    byId: publicProcedure.input(z.object({ id: z.number() })).query(({ input }) => getPopById(input.id)),
    create: protectedProcedure
      .input(z.object({ code: z.string(), title: z.string(), sector: z.string(), objective: z.string().optional().nullable(), steps: z.string(), responsible: z.string().optional().nullable(), version: z.string().optional().nullable() }))
      .mutation(({ input }) => createPop(input as any)),
    update: protectedProcedure
      .input(z.object({ id: z.number(), data: z.object({ code: z.string().optional(), title: z.string().optional(), sector: z.string().optional(), objective: z.string().optional().nullable(), steps: z.string().optional(), responsible: z.string().optional().nullable(), version: z.string().optional().nullable(), active: z.enum(["sim", "nao"]).optional() }) }))
      .mutation(({ input }) => updatePop(input.id, input.data as any)),
    delete: protectedProcedure.input(z.object({ id: z.number() })).mutation(({ input }) => deletePop(input.id)),

    // Gera um POP automaticamente via IA a partir de um erro da biblioteca
    generateFromError: protectedProcedure
      .input(z.object({
        errorCode: z.string(),
        errorDescription: z.string(),
        errorCategory: z.string(),
        correction: z.string(),
        // histórico de ocorrências para enriquecer o contexto
        occurrenceCount: z.number().optional(),
        totalCost: z.number().optional(),
      }))
      .mutation(async ({ input }) => {
        const prompt = `Você é um especialista em qualidade e processos industriais de uma fábrica de letreiros chamada Letreiros Express.

Com base nas informações abaixo sobre um tipo de erro de retrabalho, crie um Procedimento Operacional Padrão (POP) completo e detalhado para PREVENIR a recorrência deste erro.

## Dados do Erro
- **Código:** ${input.errorCode}
- **Categoria/Setor:** ${input.errorCategory}
- **Descrição do erro:** ${input.errorDescription}
- **Ação corretiva documentada:** ${input.correction}
${input.occurrenceCount ? `- **Ocorrências registradas:** ${input.occurrenceCount}` : ""}
${input.totalCost ? `- **Custo total acumulado:** R$ ${input.totalCost.toFixed(2)}` : ""}

Crie um POP estruturado com:
1. **Objetivo** — o que este POP visa prevenir/garantir (2-3 frases)
2. **Passos detalhados** — mínimo 5 passos numerados, cada um com ação clara e verificação
3. **Pontos de atenção** — riscos e cuidados específicos
4. **Critério de aceitação** — como saber que o processo foi executado corretamente

O POP deve ser prático, direto e aplicável no chão de fábrica. Use linguagem simples e imperativa (ex: "Verifique...", "Aplique...", "Confirme...").`;

        const response = await invokeLLM({
          messages: [
            { role: "system", content: "Você é um especialista em qualidade industrial e criação de POPs para fábricas de letreiros. Responda sempre em português brasileiro." },
            { role: "user", content: prompt },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "pop_gerado",
              strict: true,
              schema: {
                type: "object",
                properties: {
                  title: { type: "string", description: "Título do POP (ex: POP - Prevenção de Erro de Solda ES-01)" },
                  objective: { type: "string", description: "Objetivo do POP em 2-3 frases" },
                  steps: {
                    type: "array",
                    description: "Lista de passos do procedimento",
                    items: {
                      type: "object",
                      properties: {
                        step: { type: "number", description: "Número do passo" },
                        action: { type: "string", description: "Ação a ser executada" },
                        check: { type: "string", description: "Verificação ou critério de aceitação do passo" },
                      },
                      required: ["step", "action", "check"],
                      additionalProperties: false,
                    },
                  },
                  attention_points: {
                    type: "array",
                    description: "Pontos de atenção e riscos",
                    items: { type: "string" },
                  },
                  acceptance_criteria: { type: "string", description: "Critério geral de aceitação do procedimento" },
                },
                required: ["title", "objective", "steps", "attention_points", "acceptance_criteria"],
                additionalProperties: false,
              },
            },
          },
        });

        const raw = (response.choices[0]?.message?.content as string) ?? "{}";
        let parsed: { title: string; objective: string; steps: Array<{step: number; action: string; check: string}>; attention_points: string[]; acceptance_criteria: string };
        try {
          parsed = JSON.parse(raw);
        } catch {
          throw new Error("Falha ao interpretar resposta da IA");
        }

        // Monta o código do POP automaticamente baseado no código do erro
        const existingPops = await listPops();
        const popCode = `POP-${input.errorCode}`;
        // Verifica se já existe um POP para este erro
        const existing = existingPops.find(p => p.code === popCode);

        // Formata os passos como texto estruturado para armazenamento
        const stepsText = [
          ...parsed.steps.map(s => `${s.step}. ${s.action}\n   ✓ ${s.check}`),
          "",
          "⚠️ PONTOS DE ATENÇÃO:",
          ...parsed.attention_points.map(p => `• ${p}`),
          "",
          "✅ CRITÉRIO DE ACEITAÇÃO:",
          parsed.acceptance_criteria,
        ].join("\n");

        if (existing) {
          // Atualiza o POP existente com nova versão
          const rawVer = (existing.version ?? "1.0").replace(/^v/i, "");
          const currentVersion = parseFloat(rawVer) || 1.0;
          const newVersion = (currentVersion + 0.1).toFixed(1);
          await updatePop(existing.id, {
            title: parsed.title,
            objective: parsed.objective,
            steps: stepsText,
            version: newVersion,
          });
          return { action: "updated", popCode, popId: existing.id, title: parsed.title, stepsText, parsed };
        } else {
          // Cria novo POP
          const result = await createPop({
            code: popCode,
            title: parsed.title,
            sector: input.errorCategory,
            objective: parsed.objective,
            steps: stepsText,
            responsible: "",
            version: "1.0",
          });
          return { action: "created", popCode, popId: result.id, title: parsed.title, stepsText, parsed };
        }
      }),

    // Incorpora o conhecimento de um erro a um POP existente via IA
    incorporateError: protectedProcedure
      .input(z.object({
        popId: z.number(),
        errorCode: z.string(),
        errorDescription: z.string(),
        errorCategory: z.string(),
        correction: z.string(),
      }))
      .mutation(async ({ input }) => {
        const pop = await getPopById(input.popId);
        if (!pop) throw new Error("POP não encontrado");

        const prompt = `Você é um especialista em qualidade industrial da Letreiros Express.

Abaixo está um POP (Procedimento Operacional Padrão) existente e um novo conhecimento sobre um erro de retrabalho que deve ser incorporado a ele.

## POP Existente
- **Código:** ${pop.code}
- **Título:** ${pop.title}
- **Objetivo atual:** ${pop.objective ?? "(não definido)"}
- **Passos/Procedimento atual:**
${pop.steps}

## Novo Conhecimento a Incorporar
- **Código do Erro:** ${input.errorCode}
- **Categoria/Setor:** ${input.errorCategory}
- **Descrição do erro:** ${input.errorDescription}
- **Ação corretiva documentada:** ${input.correction}

## Tarefa
Atualize o POP incorporando o novo conhecimento de forma coerente e complementar ao conteúdo existente. Não remova passos já existentes — apenas enriqueça, adicione ou refine.

Retorne o POP atualizado com:
1. **Objetivo** — revisado se necessário (2-3 frases)
2. **Passos detalhados** — lista completa e enriquecida com os novos conhecimentos
3. **Pontos de atenção** — incluindo os novos riscos identificados
4. **Critério de aceitação** — revisado se necessário

Use linguagem simples e imperativa ("Verifique...", "Aplique...", "Confirme...").`;

        const response = await invokeLLM({
          messages: [
            { role: "system", content: "Você é um especialista em qualidade industrial e criação de POPs para fábricas de letreiros. Responda sempre em português brasileiro." },
            { role: "user", content: prompt },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "pop_atualizado",
              strict: true,
              schema: {
                type: "object",
                properties: {
                  objective: { type: "string" },
                  steps: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        step: { type: "number" },
                        action: { type: "string" },
                        check: { type: "string" },
                      },
                      required: ["step", "action", "check"],
                      additionalProperties: false,
                    },
                  },
                  attention_points: { type: "array", items: { type: "string" } },
                  acceptance_criteria: { type: "string" },
                },
                required: ["objective", "steps", "attention_points", "acceptance_criteria"],
                additionalProperties: false,
              },
            },
          },
        });

        const raw = (response.choices[0]?.message?.content as string) ?? "{}";
        let parsed: { objective: string; steps: Array<{step: number; action: string; check: string}>; attention_points: string[]; acceptance_criteria: string };
        try { parsed = JSON.parse(raw); } catch { throw new Error("Falha ao interpretar resposta da IA"); }

        const stepsText = [
          ...parsed.steps.map(s => `${s.step}. ${s.action}\n   ✓ ${s.check}`),
          "",
          "⚠️ PONTOS DE ATENÇÃO:",
          ...parsed.attention_points.map(p => `• ${p}`),
          "",
          "✅ CRITÉRIO DE ACEITAÇÃO:",
          parsed.acceptance_criteria,
        ].join("\n");

        const rawVer = (pop.version ?? "1.0").replace(/^v/i, "");
        const currentVersion = parseFloat(rawVer) || 1.0;
        const newVersion = (currentVersion + 0.1).toFixed(1);

        await updatePop(input.popId, {
          objective: parsed.objective,
          steps: stepsText,
          version: newVersion,
        });

        return { popId: input.popId, popCode: pop.code, title: pop.title, newVersion, stepsText, parsed };
      }),
    // Gera um POP unificado por categoria abrangendo todos os erros da categoria
    generateFromCategory: protectedProcedure
      .input(z.object({
        category: z.string(),
        errors: z.array(z.object({
          code: z.string(),
          description: z.string(),
          correction: z.string(),
          imageUrl: z.string().optional().nullable(),
        })),
      }))
      .mutation(async ({ input }) => {
        const errorsText = input.errors.map(e =>
          `- **${e.code}** — ${e.description}\n  Ação corretiva: ${e.correction}`
        ).join("\n");
        // Coletar imagens dos erros para incluir no POP
        const errorImages = input.errors
          .filter(e => e.imageUrl)
          .map(e => ({ code: e.code, description: e.description, imageUrl: e.imageUrl! }));

        const prompt = `Você é um especialista em qualidade e processos industriais da Letreiros Express (fábrica de letreiros).
Crie um Procedimento Operacional Padrão (POP) UNIFICADO para a categoria "${input.category}" que abranja e previna TODOS os erros listados abaixo.

## Erros da Categoria ${input.category}
${errorsText}

## REGRA CRÍTICA — PRESERVAÇÃO INTEGRAL DAS INSTRUÇÕES
⚠️ NUNCA abrevie, resuma, encurte ou remova qualquer parte do texto das "Ações corretivas" fornecidas acima.
Cada campo "Ação corretiva" deve aparecer INTEGRALMENTE no campo "action" do passo correspondente.
Você pode COMPLEMENTAR com contexto adicional APÓS o texto original, mas JAMAIS pode remover, encurtar ou parafrasear o conteúdo original.
Se a ação corretiva original tiver 3 frases, o campo action deve conter essas mesmas 3 frases + eventuais complementos.

## Instruções
O POP deve:
- Ter um objetivo geral que cubra todos os erros da categoria
- Ter um passo dedicado para CADA erro listado, com o texto da ação corretiva PRESERVADO INTEGRALMENTE
- Cada passo deve ser claro, acionável e verificarável no chão de fábrica
- Incluir pontos de atenção específicos para os riscos desta categoria
- Usar linguagem simples e imperativa ("Verifique...", "Aplique...", "Confirme...")
- Ser prático e direto, voltado para treinamento de mão-de-obra
- Mínimo de 6 passos; adicione passos de preparação e verificação final além dos passos de cada erro`;

        const response = await invokeLLM({
          messages: [
            { role: "system", content: "Você é um especialista em qualidade industrial e criação de POPs para fábricas de letreiros. Responda sempre em português brasileiro." },
            { role: "user", content: prompt },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "pop_categoria",
              strict: true,
              schema: {
                type: "object",
                properties: {
                  title: { type: "string", description: "Título do POP (ex: POP - Iluminação)" },
                  objective: { type: "string", description: "Objetivo geral do POP em 2-3 frases" },
                  steps: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        step: { type: "number" },
                        action: { type: "string" },
                        check: { type: "string" },
                      },
                      required: ["step", "action", "check"],
                      additionalProperties: false,
                    },
                  },
                  attention_points: { type: "array", items: { type: "string" } },
                  acceptance_criteria: { type: "string" },
                },
                required: ["title", "objective", "steps", "attention_points", "acceptance_criteria"],
                additionalProperties: false,
              },
            },
          },
        });

        const raw = (response.choices[0]?.message?.content as string) ?? "{}";
        let parsed: { title: string; objective: string; steps: Array<{step: number; action: string; check: string}>; attention_points: string[]; acceptance_criteria: string };
        try { parsed = JSON.parse(raw); } catch { throw new Error("Falha ao interpretar resposta da IA"); }

        const stepsText = [
          ...parsed.steps.map(s => `${s.step}. ${s.action}\n   \u2713 ${s.check}`),
          "",
          "\u26a0\ufe0f PONTOS DE ATEN\u00c7\u00c3O:",
          ...parsed.attention_points.map(p => `\u2022 ${p}`),
          "",
          "\u2705 CRIT\u00c9RIO DE ACEITA\u00c7\u00c3O:",
          parsed.acceptance_criteria,
        ].join("\n");

        // Código do POP baseado na categoria
        const categorySlug = input.category.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
        const popCode = `POP-${categorySlug}`;
        const existingPops = await listPops();
        const existing = existingPops.find(p => p.code === popCode);

        if (existing) {
          const rawVer = (existing.version ?? "1.0").replace(/^v/i, "");
          const newVersion = ((parseFloat(rawVer) || 1.0) + 0.1).toFixed(1);
          await updatePop(existing.id, { title: parsed.title, objective: parsed.objective, steps: stepsText, version: newVersion });
          return { action: "updated", popCode, popId: existing.id, title: parsed.title, stepsText, parsed, errorImages };
        } else {
          const result = await createPop({
            code: popCode,
            title: parsed.title,
            sector: input.category,
            objective: parsed.objective,
            steps: stepsText,
            responsible: "",
            version: "1.0",
          });
          return { action: "created", popCode, popId: result.id, title: parsed.title, stepsText, parsed, errorImages };
        }
      }),

    // Edição manual de texto do POP
    updateContent: publicProcedure      .input(z.object({
        id: z.number(),
        title: z.string().optional(),
        objective: z.string().optional().nullable(),
        steps: z.string().optional(),
        responsible: z.string().optional().nullable(),
        version: z.string().optional().nullable(),
        sector: z.string().optional(),
      }))
      .mutation(({ input }) => {
        const { id, ...data } = input;
        return updatePop(id, data as any);
      }),

    // Upload de imagem em anexo ao POP
    uploadImage: publicProcedure
      .input(z.object({
        popId: z.number(),
        fileName: z.string(),
        url: z.string().url(),
        key: z.string().min(1),
        mimeType: z.string().default("image/jpeg"),
      }))
      .mutation(async ({ input }) => {
        // Busca o POP e adiciona a imagem à lista de attachments
        const pop = await getPopById(input.popId);
        if (!pop) throw new TRPCError({ code: "NOT_FOUND", message: "POP não encontrado" });
        let attachments: string[] = [];
        try {
          attachments = pop.attachments ? JSON.parse(pop.attachments as string) : [];
        } catch { attachments = []; }
        attachments.push(input.url);
        await updatePop(input.popId, { attachments: JSON.stringify(attachments) } as any);
        return { url: input.url, attachments };
      }),

    // Remove imagem de anexo do POP
    removeImage: publicProcedure
      .input(z.object({ popId: z.number(), url: z.string() }))
      .mutation(async ({ input }) => {
        const pop = await getPopById(input.popId);
        if (!pop) throw new TRPCError({ code: "NOT_FOUND", message: "POP não encontrado" });
        let attachments: string[] = [];
        try {
          attachments = pop.attachments ? JSON.parse(pop.attachments as string) : [];
        } catch { attachments = []; }
        attachments = attachments.filter(u => u !== input.url);
        await updatePop(input.popId, { attachments: JSON.stringify(attachments) } as any);
        return { attachments };
      }),

    // Registrar acesso (visualização) a um POP
    registrarAcesso: protectedProcedure
      .input(z.object({
        popId: z.number(),
        popCode: z.string(),
        popTitle: z.string(),
        tipo: z.enum(["visualizacao", "download"]).default("visualizacao"),
      }))
      .mutation(async ({ input, ctx }) => {
        const { getDb } = await import("./db/db");
        const db = await getDb();
        if (!db) return { success: false };
        const { popAcessos } = await import("../drizzle/schema");
        await db.insert(popAcessos).values({
          popId: input.popId,
          popCode: input.popCode,
          popTitle: input.popTitle,
          usuarioNome: ctx.user.name ?? ctx.user.email ?? "desconhecido",
          usuarioEmail: ctx.user.email ?? null,
          tipo: input.tipo,
        });
        return { success: true };
      }),

    // Relatório de acessos/downloads de POPs
    relatorioAcessos: protectedProcedure
      .input(z.object({
        popId: z.number().optional(),
        tipo: z.enum(["visualizacao", "download", "todos"]).default("todos"),
        dataInicio: z.string().optional(), // ISO date string
        dataFim: z.string().optional(),
      }).optional())
      .query(async ({ input }) => {
        const { getDb } = await import("./db/db");
        const db = await getDb();
        if (!db) return [];
        const { popAcessos } = await import("../drizzle/schema");
        const { desc: descOrder, eq: eqOp, and: andOp, gte: gteOp, lte: lteOp } = await import("drizzle-orm");
        const conditions: any[] = [];
        if (input?.popId) conditions.push(eqOp(popAcessos.popId, input.popId));
        if (input?.tipo && input.tipo !== "todos") conditions.push(eqOp(popAcessos.tipo, input.tipo as any));
        if (input?.dataInicio) conditions.push(gteOp(popAcessos.createdAt, new Date(input.dataInicio)));
        if (input?.dataFim) conditions.push(lteOp(popAcessos.createdAt, new Date(input.dataFim + "T23:59:59")));
        const where = conditions.length > 0 ? andOp(...conditions) : undefined;
        const rows = await db.select().from(popAcessos).where(where).orderBy(descOrder(popAcessos.createdAt)).limit(500);
        return rows;
      }),

    // Estatísticas de acessos por POP
    estatisticasAcessos: protectedProcedure.query(async () => {
      const { getDb } = await import("./db/db");
      const db = await getDb();
      if (!db) return [];
      const { popAcessos } = await import("../drizzle/schema");
      const { sql: sqlRaw, desc: descOrder } = await import("drizzle-orm");
      const rows = await db
        .select({
          popCode: popAcessos.popCode,
          popTitle: popAcessos.popTitle,
          totalVisualizacoes: sqlRaw<number>`SUM(CASE WHEN ${popAcessos.tipo} = 'visualizacao' THEN 1 ELSE 0 END)`,
          totalDownloads: sqlRaw<number>`SUM(CASE WHEN ${popAcessos.tipo} = 'download' THEN 1 ELSE 0 END)`,
          total: sqlRaw<number>`COUNT(*)`,
          ultimoAcesso: sqlRaw<Date>`MAX(${popAcessos.createdAt})`,
        })
        .from(popAcessos)
        .groupBy(popAcessos.popCode, popAcessos.popTitle)
        .orderBy(descOrder(sqlRaw`COUNT(*)`));
      return rows;
    }),
  }),

  // ─── GERENCIAMENTO DE USUÁRIOS (master/admin) ────────────────────────────
  // Login/logout/sessão em si ficam a cargo do Better Auth (/api/auth/*,
  // authClient no client) — esta seção só cobre o CRUD administrativo, que
  // continua tendo regras de negócio próprias (modo bootstrap, roles sem
  // e-mail) sem equivalente pronto no plugin admin.
  localUsers: router({
    // Endpoint público para seletores de responsável em todo o sistema
    activeList: publicProcedure.query(async () => {
      const db = await getDb();
      if (!db) return [];
      const rows = await db
        .select({ id: userTable.id, name: userTable.name, role: userTable.role })
        .from(userTable)
        .where(or(isNull(userTable.banned), eq(userTable.banned, false)))
        .orderBy(asc(userTable.name));
      return rows;
    }),
    list: publicProcedure.query(async ({ ctx }) => {
      const db = await getDb();
      if (!db) return [];
      const total = await countUsers();
      // Modo bootstrap: se não há usuários, permite acesso livre
      if (total > 0) assertAdminOrMaster(ctx);
      const rows = await db
        .select({
          id: userTable.id, name: userTable.name, email: userTable.email,
          username: userTable.username, role: userTable.role, banned: userTable.banned,
        })
        .from(userTable)
        .orderBy(asc(userTable.name));
      // "active" (sim/nao) é o vocabulário usado no resto do app —
      // mapeado aqui a partir de `banned` (Better Auth) pra não precisar
      // reescrever a UI existente (client/src/pages/admin/Usuarios.tsx).
      return rows.map(u => ({ ...u, active: u.banned ? ("nao" as const) : ("sim" as const) }));
    }),

    create: publicProcedure
      .input(z.object({
        name: z.string().min(2),
        email: z.string().email().optional(),
        password: z.string().min(6),
        role: z.enum(APP_ROLES),
      }))
      .mutation(async ({ input, ctx }) => {
        const total = await countUsers();
        // Modo bootstrap: se não há usuários, qualquer um pode criar o primeiro
        if (total > 0) assertAdminOrMaster(ctx);
        // Usuários de produção/empacotamento podem ser criados sem e-mail
        const needsEmail = input.role !== "producao" && input.role !== "empacotamento";
        if (needsEmail && !input.email) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "E-mail obrigatório para esta função" });
        }
        const name = input.name.trim();
        // Com e-mail real: username = e-mail (login por e-mail OU nome
        // funciona igual pra todo mundo). Sem e-mail: só existe o e-mail
        // sintético (não serve pra digitar no login), então username vira
        // o slug do nome — é isso que o usuário de fato vai digitar.
        const email = input.email
          ? input.email.toLowerCase()
          : `${slugifyName(name)}@local.internal`;
        const username = input.email ? email : slugifyName(name);
        // Chamada server-trusted (sem headers): a autorização já foi feita
        // acima (bootstrap ou assertAdminOrMaster) — não depende de o
        // chamador já ter uma sessão do Better Auth reconhecida como admin,
        // o que é necessário pro próprio modo bootstrap funcionar.
        const { user } = await auth.api.createUser({
          body: {
            email,
            password: input.password,
            name,
            role: input.role,
            data: { username, displayUsername: name },
          },
        });
        return { id: user.id, name: user.name, email: user.email, role: input.role };
      }),

    update: publicProcedure
      .input(z.object({
        id: z.string(),
        name: z.string().min(2).optional(),
        role: z.enum(APP_ROLES).optional(),
        password: z.string().min(6).optional(),
        active: z.enum(["sim", "nao"]).optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        const total = await countUsers();
        if (total > 0) assertAdminOrMaster(ctx);
        const headers = fromNodeHeaders(ctx.req.headers);
        const { id, password, active, ...rest } = input;
        if (Object.keys(rest).length > 0) {
          await auth.api.adminUpdateUser({ body: { userId: id, data: rest }, headers });
        }
        if (password) {
          await auth.api.setUserPassword({ body: { userId: id, newPassword: password }, headers });
        }
        if (active === "nao") {
          await auth.api.banUser({ body: { userId: id }, headers });
        } else if (active === "sim") {
          await auth.api.unbanUser({ body: { userId: id }, headers });
        }
        return { ok: true };
      }),

    delete: publicProcedure
      .input(z.object({ id: z.string() }))
      .mutation(async ({ input, ctx }) => {
        const total = await countUsers();
        if (total > 0) assertAdminOrMaster(ctx);
        await auth.api.removeUser({
          body: { userId: input.id },
          headers: fromNodeHeaders(ctx.req.headers),
        });
        return { ok: true };
      }),
  }),

  // ─── PERMISSÕES POR ROLE ──────────────────────────────────────────────────
  permissions: router({
    getAll: protectedProcedure.use(requireRole("admin", "master")).query(async () => {
      const rows = await getAllRolePermissions();
      // Retorna matriz: { role: { pageKey: boolean } }
      const matrix: Record<string, Record<string, boolean>> = {};
      for (const role of APP_ROLES) {
        matrix[role] = {};
        for (const page of PAGE_KEYS) {
          matrix[role][page] = role === "master" || role === "admin" || hasDefaultPagePermission(role, page);
        }
      }
      for (const row of rows) {
        if (!matrix[row.role]) matrix[row.role] = {};
        matrix[row.role][row.pageKey] = row.canAccess === "sim";
      }
      return matrix;
    }),

    set: protectedProcedure
      .use(requireRole("admin", "master"))
      .input(z.object({
        role: z.enum(APP_ROLES),
        pageKey: z.string(),
        canAccess: z.boolean(),
      }))
      .mutation(async ({ input }) => {
        return setRolePermission(input.role, input.pageKey, input.canAccess ? "sim" : "nao");
      }),

    myPermissions: publicProcedure.query(async ({ ctx }) => {
      // Retorna as páginas que o usuário atual pode acessar
      if (!ctx.user) return [];
      return getPermissionsForRole(ctx.user.role);
    }),
  }),
  // ─── COMENTÁRIOS DA BASE DE CONHECIMENTO ──────────────────────────────────────────────────────
  knowledgeComments: router({
    list: publicProcedure
      .input(z.object({ knowledgeId: z.number() }))
      .query(async ({ input }) => {
        return listKnowledgeComments(input.knowledgeId);
      }),
    create: publicProcedure
      .input(z.object({
        knowledgeId: z.number(),
        author: z.string().min(1).max(128).default("Equipe"),
        content: z.string().min(1),
      }))
      .mutation(async ({ input }) => {
        await createKnowledgeComment(input);
        return { ok: true };
      }),
    delete: publicProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        await deleteKnowledgeComment(input.id);
        return { ok: true };
      }),
  }),

  price: router({
    listModelCatalog: protectedProcedure.query(async () => {
      const db = await getDb();
      if (!db) return { produtos: [], mapeamentos: [], produtividades: [] };
      const [catalogo, salvos, materiais, kits, produtosLocais] = await Promise.all([
        listarProdutosEspelhados(db),
        db.select().from(priceTableModelMappings),
        listarMateriasPrimasEspelhadas(db),
        db.select().from(estudioKits),
        db.select().from(produtos),
      ]);
      const nomesPorId = new Map(materiais.map(item => [item.id, item.nome]));
      const idsProdutividade = new Set([...nomesPorId].filter(([, nome]) => ehMateriaProdutividade(nome)).map(([id]) => id));
      const salvosPorModelo = new Map(salvos.map(item => [`${item.mubisysProdutoId}_${item.mubisysModeloId}`, item]));
      const kitsPorModelo = new Map(kits.map(item => [item.chave, item.dadosJson]));
      const produtosLocaisPorModelo = new Map(produtosLocais.map(item => [`${item.mubisysProdutoId}_${item.mubisysModeloId}`, item]));
      const mapeamentos = catalogo.flatMap(produto => produto.modelos.map(modelo => {
        const chave = `${produto.id}_${modelo.id}`;
        const salvo = salvosPorModelo.get(chave);
        const kit = kitsPorModelo.get(chave);
        const produtividadeKit = Array.isArray(kit?.produtividadesRelacionadas)
          ? kit.produtividadesRelacionadas.filter((id): id is number => typeof id === "number" && idsProdutividade.has(id))
          : [];
        const produtoLocal = produtosLocaisPorModelo.get(chave);
        return {
          mubisysProdutoId: produto.id,
          mubisysModeloId: modelo.id,
          produtividadeIds: salvo?.produtividadeIds ?? produtividadeKit,
          produtividadeObservacao: salvo?.produtividadeObservacao ?? null,
          principalPriceId: salvo ? salvo.principalPriceId : produtoLocal?.idPrecificacao ?? null,
          novoClientePriceId: salvo?.novoClientePriceId ?? null,
        };
      }));
      return {
        produtos: catalogo.map(produto => ({ id: produto.id, nome: produto.nome, categoria: produto.categoria, modelos: produto.modelos.map(modelo => ({ id: modelo.id, nome: modelo.nome })) })),
        mapeamentos,
        produtividades: materiais.filter(item => idsProdutividade.has(item.id)).map(item => ({ id: item.id, nome: item.nome })),
      };
    }),
    saveModelMapping: protectedProcedure
      .use(requireRole("gestor", "admin", "master"))
      .input(z.object({
        produtoId: z.number().int().positive(), modeloId: z.number().int().positive(),
        tabela: z.enum(["principal", "novo_cliente"]),
        priceId: z.number().int().positive().nullable(),
        produtividadeIds: z.array(z.number().int().positive()).max(100),
        produtividadeObservacao: z.string().max(500).nullable().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco indisponível." });
        const catalogo = await listarProdutosEspelhados(db);
        const produto = catalogo.find(item => item.id === input.produtoId);
        if (!produto?.modelos.some(item => item.id === input.modeloId)) throw new TRPCError({ code: "BAD_REQUEST", message: "O modelo não pertence ao catálogo atual do MubiSys." });
        if (new Set(input.produtividadeIds).size !== input.produtividadeIds.length) throw new TRPCError({ code: "BAD_REQUEST", message: "Remova produtividades repetidas." });
        if (input.priceId != null) {
          const paginas = input.tabela === "principal" ? [1, 2, 3] : [11, 12, 13];
          const secoes = await listPriceTableSections();
          const faixaExiste = secoes.some(secao => {
            if (!paginas.includes(secao.page)) return false;
            try {
              const conteudo = JSON.parse(secao.contentJson) as { rows?: Array<{ id?: number }>; items?: Array<{ id?: number }> };
              return [...(conteudo.rows ?? []), ...(conteudo.items ?? [])].some(item => item.id === input.priceId);
            } catch { return false; }
          });
          if (!faixaExiste) throw new TRPCError({ code: "BAD_REQUEST", message: "A faixa selecionada não existe nesta tabela." });
        }
        const atuais = await listarMateriasPrimasEspelhadas(db);
        const idsPermitidos = new Set(atuais.filter(item => ehMateriaProdutividade(item.nome)).map(item => item.id));
        if (input.produtividadeIds.some(id => !idsPermitidos.has(id))) throw new TRPCError({ code: "BAD_REQUEST", message: "Selecione apenas produtividades de solda cadastradas na Tabela de Preços." });
        const [existente] = await db.select().from(priceTableModelMappings).where(and(eq(priceTableModelMappings.mubisysProdutoId, input.produtoId), eq(priceTableModelMappings.mubisysModeloId, input.modeloId))).limit(1);
        const valores = {
          mubisysProdutoId: input.produtoId, mubisysModeloId: input.modeloId,
          produtividadeIds: input.produtividadeIds,
          produtividadeObservacao: input.produtividadeObservacao?.trim() || null,
          principalPriceId: input.tabela === "principal" ? input.priceId : existente?.principalPriceId ?? null,
          novoClientePriceId: input.tabela === "novo_cliente" ? input.priceId : existente?.novoClientePriceId ?? null,
          updatedBy: ctx.user.name ?? ctx.user.email ?? "usuário", updatedAt: new Date(),
        };
        await db.insert(priceTableModelMappings).values(valores).onConflictDoUpdate({
          target: [priceTableModelMappings.mubisysProdutoId, priceTableModelMappings.mubisysModeloId],
          set: valores,
        });
        return { ok: true };
      }),
    list: protectedProcedure
      .input(z.object({ page: z.number().optional() }))
      .query(async ({ input }) => {
        const secoes = await listPriceTableSections(input.page);
        return secoes.filter(secao => secao.page !== PAGINA_CONFIG_VALORES_MINIMOS);
      }),
    getMinimums: protectedProcedure.query(async () => ({
      items: await getPriceTableMinimums(),
    })),
    updateMinimums: protectedProcedure
      .use(requireRole("master"))
      .input(valoresMinimosSchema)
      .mutation(async ({ input, ctx }) => {
        const items = input.items.map(item => ({
          ...item,
          servico: item.servico.trim(),
          observacoes: item.observacoes.map(observacao => observacao.trim()),
        }));
        await savePriceTableMinimums(items, ctx.user.name ?? ctx.user.email ?? "usuário");
        return { ok: true };
      }),
    getMeta: protectedProcedure
      .query(async () => {
        return getPriceTableMeta();
      }),
    update: protectedProcedure
      .input(z.object({
        id: z.number(),
        sectionTitle: z.string().optional(),
        contentJson: z.string().optional(),
        notes: z.string().nullable().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        const configMinimum = (await listPriceTableSections(PAGINA_CONFIG_VALORES_MINIMOS))
          .some(secao => secao.id === input.id);
        if (configMinimum) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Edite os valores mínimos pelo painel próprio." });
        }
        const { id, ...data } = input;
        await updatePriceTableSection(id, data, ctx.user.name ?? ctx.user.email ?? "usuário");
        return { ok: true };
      }),
    addSection: protectedProcedure
      .input(z.object({
        page: z.number(),
        sectionTitle: z.string(),
        contentJson: z.string(),
        notes: z.string().nullable().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        if (input.page === PAGINA_CONFIG_VALORES_MINIMOS) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Esta página é reservada à configuração dos valores mínimos." });
        }
        const id = await addPriceTableSection(input, ctx.user.name ?? ctx.user.email ?? "usuário");
        return { ok: true, id };
      }),
    criarTabelaUnificada2027: protectedProcedure
      .use(requireRole("gestor", "admin", "master"))
      .mutation(async ({ ctx }) => {
        return criarTabelaUnificada2027(ctx.user.name ?? ctx.user.email ?? "usuário");
      }),
    deleteSection: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input, ctx }) => {
        const configMinimum = (await listPriceTableSections(PAGINA_CONFIG_VALORES_MINIMOS))
          .some(secao => secao.id === input.id);
        if (configMinimum) {
          throw new TRPCError({ code: "FORBIDDEN", message: "A configuração compartilhada não pode ser removida por aqui." });
        }
        await deletePriceTableSection(input.id, ctx.user.name ?? ctx.user.email ?? "usuário");
        return { ok: true };
      }),
    listBlockAffiliations: protectedProcedure.query(async () => {
      const db = await getDb();
      if (!db) return [];
      const [pares, afiliacoes, catalogo] = await Promise.all([
        db.select().from(priceTableBlockPairs),
        db.select().from(priceTableAffiliations),
        listarProdutosEspelhados(db),
      ]);
      const produtoPorId = new Map(catalogo.map(produto => [produto.id, produto]));
      return pares.map(par => ({
        id: par.id,
        principalSectionId: par.principalSectionId,
        novoClienteSectionId: par.novoClienteSectionId,
        produtos: afiliacoes.filter(item => item.blockPairId === par.id)
          .map(({ id, mubisysProdutoId, mubisysModeloIds, nomeProduto, categoria }) => ({
            id, mubisysProdutoId, mubisysModeloIds, nomeProduto, categoria,
            modelos: produtoPorId.get(mubisysProdutoId)?.modelos.map(({ id: modeloId, nome }) => ({ id: modeloId, nome })) ?? [],
          })),
      }));
    }),
    replaceBlockProducts: protectedProcedure
      .use(requireRole("gestor", "admin", "master"))
      .input(z.object({
        principalSectionId: z.number().int().positive(),
        produtos: z.array(z.object({
          mubisysProdutoId: z.number().int().positive(),
          mubisysModeloIds: z.array(z.number().int().positive()).min(1).max(500).nullable().optional(),
          nomeProduto: z.string().min(1).max(256),
          categoria: z.string().max(128).optional().nullable(),
        })).max(500),
      }))
      .mutation(async ({ input, ctx }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco indisponivel." });
        const ids = input.produtos.map(item => item.mubisysProdutoId);
        if (new Set(ids).size !== ids.length) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Remova produtos duplicados antes de salvar." });
        }
        const catalogo = await listarProdutosEspelhados(db);
        const produtoPorId = new Map(catalogo.map(produto => [produto.id, produto]));
        const produtosValidos = input.produtos.map(item => {
          const produto = produtoPorId.get(item.mubisysProdutoId);
          if (!produto) throw new TRPCError({ code: "BAD_REQUEST", message: "Um dos produtos nao esta mais disponivel no espelho MubiSys." });
          const modeloIds = item.mubisysModeloIds ?? null;
          if (modeloIds && new Set(modeloIds).size !== modeloIds.length) throw new TRPCError({ code: "BAD_REQUEST", message: "Remova modelos duplicados antes de salvar." });
          if (modeloIds && modeloIds.some(id => !produto.modelos.some(modelo => modelo.id === id))) throw new TRPCError({ code: "BAD_REQUEST", message: "Um dos modelos não pertence mais ao produto selecionado." });
          return { mubisysProdutoId: produto.id, mubisysModeloIds: modeloIds, nomeProduto: produto.nome, categoria: produto.categoria || null };
        });
        const ator = ctx.user.name ?? ctx.user.email ?? "usuario";
        await db.transaction(async tx => {
          const [par] = await tx.select().from(priceTableBlockPairs)
            .where(eq(priceTableBlockPairs.principalSectionId, input.principalSectionId)).limit(1);
          if (!par) throw new TRPCError({ code: "NOT_FOUND", message: "Este bloco nao possui par cadastrado entre as tabelas." });
          const antes = await tx.select({ mubisysProdutoId: priceTableAffiliations.mubisysProdutoId, mubisysModeloIds: priceTableAffiliations.mubisysModeloIds, nomeProduto: priceTableAffiliations.nomeProduto, categoria: priceTableAffiliations.categoria })
            .from(priceTableAffiliations).where(eq(priceTableAffiliations.blockPairId, par.id));
          await tx.delete(priceTableAffiliations).where(eq(priceTableAffiliations.blockPairId, par.id));
          if (produtosValidos.length) {
            await tx.insert(priceTableAffiliations).values(produtosValidos.map(item => ({
              blockPairId: par.id,
              mubisysProdutoId: item.mubisysProdutoId,
              mubisysModeloIds: item.mubisysModeloIds,
              nomeProduto: item.nomeProduto.trim(),
              categoria: item.categoria?.trim() || null,
              createdBy: ator,
              updatedBy: ator,
            })));
          }
          await tx.insert(priceTableAffiliationHistory).values({
            blockPairId: par.id,
            action: antes.length ? "replace" : "create",
            beforeJson: JSON.stringify(antes),
            afterJson: JSON.stringify(produtosValidos),
            actor: ator,
          });
        });
        return { ok: true };
      }),
    getRevenueAnalysis: protectedProcedure
      .input(z.object({
        mes: z.number().int().min(1).max(12), ano: z.number().int().min(2020).max(2030),
        tabela: z.enum(["principal", "novo_cliente"]).optional(), sectionId: z.number().int().positive().optional(),
        produtoId: z.number().int().positive().optional(), modeloId: z.number().int().positive().optional(),
      }))
      .query(async ({ input }) => obterAnaliseReceitaTabela(input)),
    getHistoricalImpact: protectedProcedure
      .input(z.object({ mes: z.number().int().min(1).max(12), ano: z.number().int().min(2020).max(2030), tabela: z.enum(["principal", "novo_cliente"]) }))
      .query(async ({ input }) => obterImpactoHistoricoTabela(input.mes, input.ano, input.tabela)),
    getHistory: protectedProcedure
      .input(z.object({ limit: z.number().int().min(1).max(1000).optional() }))
      .query(async ({ input }) => {
        return listPriceTableHistory(input.limit ?? 100);
      }),
  }),
  // ─── PERFORMANCE ────────────────────────────────────────────────────────────────
  performance: performanceRouter,
  performanceAbc: performanceAbcRouter,
  performanceComercial: performanceComercialRouter,
  retencaoClientesNovos: retencaoClientesNovosRouter,
  whatsappImagem: whatsappImagemRouter,
  guiaFornecedores: guiaFornecedoresRouter,
  midiasBiblioteca: midiasBibliotecaRouter,
  insightsComerciais: insightsComerciaisRouter,
  analiseGeografica: analiseGeograficaRouter,
  metricas: metricasRouter,
  crm: crmRouter,
  crmReferrals: crmReferralsRouter,
  leadsCnpj: leadsCnpjRouter,
  perfilClientesCnpj: perfilClientesCnpjRouter,
  planosAcaoComercial: planosAcaoComercialRouter,
  campanhasWhatsapp: campanhasWhatsappRouter,
  cotacoesExternas: cotacoesExternasRouter,
  radarMercado: radarMercadoRouter,
  precificacao: precificacaoRouter,
  custoLed: custoLedRouter,
  perfilEstoque: perfilEstoqueRouter,
  auditoria: auditoriaRouter,
  cargos: cargosRouter,
  curriculos: curriculosRouter,
  empacotamento: empacotamentoRouter,
  // ─── BIBLIOTECA DE ARQUIVOS ─────────────────────────────────────────────────────
  bibliotecaArquivos: bibliotecaArquivosRouter,
  // ─── QUALIDADE ────────────────────────────────────────────────────────────────
  acoesCorretivas: acoesCorretivasRouter,
  metasRetrabalho: metasRetrabalhoRouter,
  planosAcao: planosAcaoRouter,
  alertas: alertasRouter,
  desempenhoColaborador: desempenhoColaboradorRouter,
  metasOperacionais: metasRouter,
  metaProdutos: metaProdutosRouter,
  produtos: produtosRouter,
  propostas: propostasRouter,
  financeiro: financeiroRouter,
  marketingFinanceiro: marketingFinanceiroRouter,
  observacoesFinanceiras: observacoesFinanceirasRouter,
  desempenhoColabMensal: desempenhoColabMensalRouter,
  treinamento: treinamentoRouter,
  // LOGISTICA ────────────────────────────────────────────────────────────────────
  transportadoras: transportadorasRouter,
  cotacoesFrete: cotacoesFreteRouter,
  cte: cteRouter,

  logistica: router({
    buscarDadosOS: publicProcedure
      .input(z.object({ osNumero: z.string() }))
      .mutation(async ({ input }) => {
        const { buscarDadosOSParaFrete } = await import("./integrations/mubisys-frete");
        return buscarDadosOSParaFrete(input.osNumero);
      }),
    analisarAssertividade: publicProcedure
      .input(z.object({ tipo: z.string(), pergunta: z.string().optional() }))
      .mutation(async ({ input }) => {
        // Coletar dados do banco para contexto
        const { getDb } = await import("./db/db");
        const db2 = await getDb();
        const { cotacoesFrete, cotacaoOpcoes, transportadoras: transpTable } = await import("../drizzle/schema");
        const cotacoes = db2 ? await db2.select().from(cotacoesFrete).limit(50) : [];
        const opcoes = db2 ? await db2.select().from(cotacaoOpcoes) : [];
        const transps = db2 ? await db2.select().from(transpTable) : [];

        const totalCotacoes = cotacoes.length;
        const concluidas = cotacoes.filter((c: any) => c.status === "concluido").length;
        const emAndamento = cotacoes.filter((c: any) => c.status === "fila" || c.status === "em_cotacao").length;

        const transpMap: Record<string, number> = {};
        opcoes.filter((o: any) => o.selecionada === "sim").forEach((o: any) => {
          const nome = o.transportadoraNome ?? "Desconhecida";
          transpMap[nome] = (transpMap[nome] ?? 0) + 1;
        });
        const rankingTransp = Object.entries(transpMap)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5)
          .map(([nome, total]) => `${nome}: ${total}x`)
          .join(", ");

        const destMap: Record<string, number> = {};
        cotacoes.forEach((c: any) => {
          const dest = `${c.municipio ?? ""}/${c.estado ?? ""}`;
          if (c.municipio) destMap[dest] = (destMap[dest] ?? 0) + 1;
        });
        const topDest = Object.entries(destMap)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5)
          .map(([dest, total]) => `${dest}: ${total}x`)
          .join(", ");

        const contexto = `
Dados do sistema de logística:
- Total de cotações: ${totalCotacoes}
- Concluídas: ${concluidas} (${totalCotacoes > 0 ? Math.round((concluidas / totalCotacoes) * 100) : 0}%)
- Em andamento: ${emAndamento}
- Transportadoras cadastradas: ${transps.length}
- Transportadoras mais selecionadas: ${rankingTransp || "nenhuma ainda"}
- Destinos mais frequentes: ${topDest || "nenhum ainda"}
`;

        let prompt = "";
        if (input.tipo === "desempenho") {
          prompt = `Com base nos dados abaixo, analise o desempenho geral da logística, identifique gargalos e sugira melhorias:\n${contexto}`;
        } else if (input.tipo === "transportadoras") {
          prompt = `Com base nos dados abaixo, faça um comparativo das transportadoras e recomende as melhores para diferentes tipos de envio:\n${contexto}`;
        } else if (input.tipo === "oportunidades") {
          prompt = `Com base nos dados abaixo, identifique oportunidades de redução de custo, melhoria de prazo e otimização de rotas:\n${contexto}`;
        } else {
          prompt = `${input.pergunta}\n\nContexto do sistema:\n${contexto}`;
        }

        const resp = await invokeLLM({
          messages: [
            { role: "system", content: "Você é um especialista em logística e transporte de cargas. Responda em português brasileiro de forma objetiva e prática, com bullet points quando adequado." },
            { role: "user", content: prompt },
          ],
        });
        const analise = resp.choices?.[0]?.message?.content ?? "Não foi possível gerar a análise.";
        return { analise };
      }),
  }),
});
export type AppRouter = typeof appRouter;
// performance router registered above in appRouter
