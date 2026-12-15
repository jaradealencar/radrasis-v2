import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { protectedProcedure, requireRole, router } from "../_core/trpc";
import { invokeLLM } from "../_core/llm";
import { getDb } from "../db/db";
import { crmMetas, crmContatos, historicoOs, historicoOrcamentos, crmProbabilidadePrevisoes, clienteOverrides, crmScripts, crmFaixaEtiquetas, crmAtividadeLog, inteligenciaAcoesClientes } from "../../drizzle/schema";
import type { CrmContato } from "../../drizzle/schema";
import {
  CACHE_KEY_ABERTOS_PADRAO,
  JANELA_ABERTOS_DIAS_PADRAO,
  getCrmAbertosCache, getCrmAbertosSyncStatus, refreshCrmAbertosCache, refreshCrmAbertosFatia, numFatias,
  CACHE_KEY_FECHADOS, refreshCrmFechadosCache, inicioJanelaFechadosCache,
  filtrarPorDiaDeCadastro,
} from "../sync/crm-abertos-cache";
import type { TrpcContext } from "../_core/context";
import {
  construirMapaConversaoClientes, normalizeEmpresaKey,
  calcularTaxaConversaoCliente,
} from "../services/probabilidadeCompra";
import {
  construirModeloProbabilidadeCrm,
  calcularProbabilidadeCrmAprendida,
  CRM_PROBABILITY_MIN_TRAINING_EXAMPLES,
  CRM_PROBABILITY_NEW_CUSTOMER_MAX_PCT,
  CRM_PROBABILITY_MODEL_VERSION,
  classificarDesfechoExplicito,
  limitarScoreCrmClienteNovo,
} from "../services/crmProbabilidadeModel";
import {
  construirPainelProbabilidade,
  construirPainelConversaoComercial,
  calcularMetricasConversaoComercial,
  CRM_PROBABILITY_BACKTEST_BASELINE,
} from "../services/crmProbabilidadePerformance";
import { parseDataFlexivel } from "../services/inteligenciaClientes";
import { safeErrorType } from "../db/db-connection";
import { UF_PARA_REGIAO, normalizarUf } from "../utils/regioesBrasil";
import { diasUteisEntre } from "../../shared/dias-uteis";

// ─── Faixas de follow-up (config compartilhada) ──────────────────────────────
export type FaixaConfig = { faixa: 1 | 2 | 3; label: string; diasInicio: number; diasFim: number };

export const FAIXA_DEFAULTS: Record<1 | 2 | 3, FaixaConfig> = {
  1: { faixa: 1, label: "Faixa 1 (1-2 du)", diasInicio: 1, diasFim: 2 },
  2: { faixa: 2, label: "Faixa 2 (3-5 du)", diasInicio: 3, diasFim: 5 },
  3: { faixa: 3, label: "Faixa 3 (6-10 du)", diasInicio: 6, diasFim: 10 },
};

// ─── Helper: calcular turno a partir do horário ───────────────────────────────
function calcTurno(date: Date): "manha" | "tarde" | "noite" {
  const h = date.getHours(); // UTC-3 (Brasília) = UTC - 3
  // Ajusta para horário de Brasília (UTC-3)
  const hBrasilia = ((h - 3) + 24) % 24;
  if (hBrasilia >= 6 && hBrasilia < 12) return "manha";
  if (hBrasilia >= 12 && hBrasilia < 18) return "tarde";
  return "noite";
}

// ─── Helper: registrar atividade no log ──────────────────────────────────────
async function logAtividade(ctx: TrpcContext, opts: {
  vendedor: string;
  acao: string;
  orcamentoId?: string;
  empresa?: string;
  detalhe?: string;
}) {
  try {
    const db = (await getDb())!;
    const agora = new Date();
    await db.insert(crmAtividadeLog).values({
      vendedor: opts.vendedor,
      localUserId: ctx.user?.id ?? null,
      acao: opts.acao,
      orcamentoId: opts.orcamentoId ?? null,
      empresa: opts.empresa ?? null,
      detalhe: opts.detalhe ?? null,
      realizadaEm: agora,
      turno: calcTurno(agora),
    } as any);
  } catch {
    // silently ignore — não deixar falha de log quebrar a ação principal
  }
}

import { eq, and, desc, sql, inArray, gte, lte } from "drizzle-orm";
import { listarOrcamentosMubiSys } from "../integrations/mubisys-client";
// ─── Helpers Mubisys ──────────────────────────────────────────────────────────

// Próxima vaga de contato (1 ou 2) livre para a proposta — mesma regra do
// registrarContato. Usada por marcarGanha/marcarPerdida para que o registro
// caia em contato1/contato2 (getPropostas) em vez de ficar só com
// numeroContato fixo, invisível na grade de datas e no filtro por resposta.
// Sem vaga livre (já esgotou as 2 tentativas regulares), mantém o valor "fora
// da faixa" de antes — nesse caso a proposta já foi para o Histórico mesmo.
async function numeroContatoParaStatusFinal(db: Awaited<ReturnType<typeof getDb>>, orcamentoId: string): Promise<number> {
  const regulares = await db!.select().from(crmContatos)
    .where(and(
      eq(crmContatos.orcamentoId, orcamentoId),
      sql`${crmContatos.canal} NOT IN ('perdida', 'garantiu_fechamento')`,
    ));
  return regulares.length < 2 ? regulares.length + 1 : 99;
}

// Normaliza nome de empresa: minúsculas, sem acentos, sem pontuação extra
function normalizeEmpresa(nome: string): string {
  return nome
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // remove acentos
    .replace(/[^a-z0-9\s]/g, "")    // remove pontuação
    .replace(/\s+/g, " ")            // colapsa espaços
    .trim();
}

function parseDate(str: string | null | undefined): Date | null {
  if (!str) return null;
  const d = new Date(str);
  return isNaN(d.getTime()) ? null : d;
}

// Cache de "orçamentos abertos" (server/sync/crm-abertos-cache.ts): mantido quente por um
// job agendado (server/sync/scheduled-sync-crm-abertos.ts, ver docs/cron-qstash.md) para
// que getPropostas/getVendedores quase nunca precisem bater ao vivo no MubiSys — o fallback
// de busca ao vivo abaixo só roda se o cache expirar (cron atrasado/fora do ar) ou no modo
// "buscar mais antigas" (30 dias, não mantido quente por cron — ver refreshCrmAbertosCache).

/**
 * Propostas "fechadas" (aprovado/faturado/concluído) criadas no período [di, df].
 * Mesmo problema/solução do cache de abertos: se o período pedido cabe inteiro
 * na janela rolante cacheada (últimos 45 dias, ver JANELA_FECHADOS_DIAS), filtra
 * em memória sem bater no MubiSys; caso contrário (período customizado mais
 * antigo — raro), busca ao vivo só para esse caso, aceitando o risco de demora
 * que já existia antes desta correção.
 */
export async function buscarOrcamentosPeriodo(di: string, df: string): Promise<any[]> {
  if (di >= inicioJanelaFechadosCache()) {
    const cacheHit = await getCrmAbertosCache(CACHE_KEY_FECHADOS);
    const todos = cacheHit ? cacheHit.itens : await refreshCrmFechadosCache();
    return filtrarPorDiaDeCadastro(todos, di, df);
  }
  const { itens } = await listarOrcamentosMubiSys({ datainicial: di, datafinal: df, perPage: 50 });
  return itens;
}

// Janela de follow-up sugerida com base nos dados históricos.
// NOTA (2026-09): cortes em dias CORRIDOS, independentes da config de Faixas
// do CRM (`crmFaixaEtiquetas`, dias ÚTEIS, editável via CRMConfig/Inteligência
// de Clientes). O campo `janela` retornado a partir daqui não é consumido em
// nenhum lugar do frontend hoje (ver tipo `Proposta` em `client/src/pages/
// comercial/CRM.tsx`) — mantido como está para não alterar comportamento não
// solicitado; considerar remoção ou realinhamento numa limpeza futura.
function janelaSugerida(diasCriado: number): string {
  if (diasCriado <= 3) return "urgente";      // dentro da janela de 60%
  if (diasCriado <= 7) return "atencao";      // janela de 13,6%
  if (diasCriado <= 15) return "risco";       // janela de 11,1%
  if (diasCriado <= 30) return "critico";     // janela de 7,9%
  return "perdido";                            // >30 dias
}

// Enriquece um orçamento "aberto" (formato bruto do MubiSys/cache) com os dados de
// follow-up derivados dos contatos já registrados no banco para ele. Extraída de dentro
// de getPropostas (era um .map() inline) para poder testar isoladamente contato1/contato2/
// meta2Contatos/qtdContatos sem precisar simular cache do MubiSys, MubiSys ao vivo ou banco —
// ver server/__tests__/crm.test.ts, "getPropostas — enriquecerPropostaComContatos".
export function enriquecerPropostaComContatos(o: any, contatos: CrmContato[]) {
  const orcId = String(o.id);
  const dataCriacaoDate = parseDate(o.data_cadastro);
  const diasCriado = dataCriacaoDate ? diasUteisEntre(dataCriacaoDate, new Date()) : 0;
  const primeiroContato = contatos.find(c => c.numeroContato === 1);
  const segundoContato = contatos.find(c => c.numeroContato === 2);
  // 'perdida'/'garantiu_fechamento' são status finais (não tentativas de contato — ver
  // registrarContato, que já os exclui do limite de 2) e não devem, sozinhos, mandar a
  // proposta para o Histórico: senão ela some da aba Ativas (e do filtro por resposta,
  // que só existe lá) assim que "Garantiu fechamento" é registrado como 2º contato.
  const contatosRegulares = contatos.filter(c => c.canal !== "perdida" && c.canal !== "garantiu_fechamento");
  const diasAteContato1 = primeiroContato
    ? Math.floor((new Date(primeiroContato.contatadoEm).getTime() - new Date(o.data_cadastro).getTime()) / (1000 * 60 * 60 * 24))
    : null;

  // Extrair nome do contato do orçamento
  const contatosOrc: any[] = Array.isArray(o.cliente_contato) ? o.cliente_contato : [];
  const primeiroContatoOrc = contatosOrc[0];
  const nomeContato = primeiroContatoOrc?.nome_contato ?? primeiroContatoOrc?.nome ?? "";
  const numeroFinanceiro = (valor: unknown): number => {
    if (typeof valor === "number") return Number.isFinite(valor) ? valor : 0;
    const texto = String(valor ?? "").trim();
    if (!texto) return 0;
    const normalizado = texto.includes(",")
      ? texto.lastIndexOf(",") > texto.lastIndexOf(".")
        ? texto.replace(/\./g, "").replace(",", ".")
        : texto.replace(/,/g, "")
      : texto;
    const numero = Number(normalizado);
    return Number.isFinite(numero) ? numero : 0;
  };
  const custo = numeroFinanceiro(o.valor_custo);
  const margem = numeroFinanceiro(o.valor_margem);
  const valorPeloCustoEMargem = custo + margem;
  const valorDosItens = Array.isArray(o.itens)
    ? o.itens.reduce((total: number, item: any) => total + numeroFinanceiro(item?.valor_total), 0)
    : 0;
  // Orçamentos abertos podem trazer `valor_total` com um valor parcial. Use a
  // composição comercial do ERP (a mesma regra do Performance Comercial); se
  // ela não estiver disponível, some as linhas e só então use o total bruto.
  const valorProposta = valorPeloCustoEMargem > 0
    ? valorPeloCustoEMargem
    : valorDosItens > 0
      ? valorDosItens
      : numeroFinanceiro(o.valor_total);
  return {
    id: orcId,
    sequencial: o.sequencial_orcamento,
    nomeContato,
    empresa: o.empresa,
    vendedor: o.vendedor,
    valor: valorProposta,
    dataCriacao: o.data_cadastro,
    diasAberto: diasCriado,
    janela: janelaSugerida(diasCriado),
    contato1: primeiroContato ? {
      data: primeiroContato.contatadoEm,
      canal: primeiroContato.canal,
      obs: primeiroContato.observacao,
    } : null,
    contato2: segundoContato ? {
      data: segundoContato.contatadoEm,
      canal: segundoContato.canal,
      obs: segundoContato.observacao,
    } : null,
    qtdContatos: contatos.length,
    contato1NoPrazo: diasAteContato1 !== null ? diasAteContato1 <= 3 : null,
    meta2Contatos: contatosRegulares.length >= 2,
  };
}

// ─── Mensagens motivacionais ──────────────────────────────────────────────────
const MOTIVACIONAL_PROMPTS = [
  "Gere uma mensagem motivacional curta (máximo 2 frases) para um vendedor de uma empresa de letreiros e comunicação visual. Mencione que ontem ele fez {propostas} propostas e que há {pendentes} propostas esperando follow-up. Use tom animado, direto e encorajador. Foque em transformar o mês em resultado.",
  "Crie uma mensagem de incentivo curta (máximo 2 frases) para um vendedor. Ele fez {propostas} propostas ontem. Tem {pendentes} oportunidades abertas esperando contato. Use metáfora de conquista ou desafio. Tom: energético e positivo.",
  "Escreva uma mensagem motivacional rápida (máximo 2 frases) para um vendedor de comunicação visual. Ontem: {propostas} propostas enviadas. Agora: {pendentes} clientes aguardando seu contato. Use linguagem de vendas, foco em resultado.",
  "Crie uma frase de motivação para vendas (máximo 2 frases). O vendedor tem {pendentes} propostas abertas e fez {propostas} ontem. Mencione que cada contato pode ser o fechamento que falta para bater a meta.",
  "Gere uma mensagem curta (máximo 2 frases) de incentivo para um vendedor. Contexto: {propostas} propostas enviadas ontem, {pendentes} aguardando follow-up. Use tom de desafio e superação.",
];

// ─── Router ───────────────────────────────────────────────────────────────────
export const crmRouter = router({
  // Atualização manual de uma fatia do cache, usada sequencialmente pela ação
  // administrativa do CRM. A consulta permanece restrita a status ABERTO.
  sincronizarPropostasFatia: protectedProcedure
    .use(requireRole("admin", "master", "gestor"))
    .input(z.object({ fatia: z.number().int().min(0) }))
    .mutation(async ({ input }) => {
      try {
        const totalFatias = numFatias(JANELA_ABERTOS_DIAS_PADRAO);
        if (input.fatia >= totalFatias) {
          throw new TRPCError({ code: "BAD_REQUEST", message: `Fatia inválida. Use um número de 0 a ${totalFatias - 1}.` });
        }
        const resultado = await refreshCrmAbertosFatia(
          CACHE_KEY_ABERTOS_PADRAO,
          JANELA_ABERTOS_DIAS_PADRAO,
          input.fatia,
        );
        return {
          fatia: input.fatia,
          totalFatias,
          di: resultado.di,
          df: resultado.df,
          quantidade: resultado.naFatia,
          totalNoCache: resultado.totalEmCache,
        };
      } catch (erro) {
        if (erro instanceof TRPCError) throw erro;
        console.error("[CRM] Falha ao sincronizar fatia de propostas abertas:", erro instanceof Error ? erro.name : "erro desconhecido");
        throw new TRPCError({
          code: "BAD_GATEWAY",
          message: "Não foi possível sincronizar esta parte das propostas abertas. Tente novamente em alguns minutos.",
        });
      }
    }),

  // Buscar propostas abertas do vendedor logado (ou de um vendedor específico para diretor)
  getPropostas: protectedProcedure
    .input(z.object({
      vendedor: z.string().optional(), // se omitido, usa o nome do usuário logado
      mes: z.number().min(1).max(12).optional(),
      ano: z.number().optional(),
      dataInicio: z.string().optional(), // YYYY-MM-DD — filtro manual de datas
      dataFim: z.string().optional(),
      preset: z.enum(["hoje", "7dias", "15dias", "mes", "personalizado"]).optional(),
    }))
    .query(async ({ ctx, input }) => {
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, "0");
      const fmtDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;

      // Calcular datas com base no preset
      let di: string;
      let df: string;
      const preset = input.preset ?? "mes";
      if (preset === "hoje") {
        di = fmtDate(now); df = fmtDate(now);
      } else if (preset === "7dias") {
        const d7 = new Date(now); d7.setDate(now.getDate() - 7);
        di = fmtDate(d7); df = fmtDate(now);
      } else if (preset === "15dias") {
        const d15 = new Date(now); d15.setDate(now.getDate() - 15);
        di = fmtDate(d15); df = fmtDate(now);
      } else if (preset === "personalizado" && input.dataInicio && input.dataFim) {
        di = input.dataInicio; df = input.dataFim;
      } else {
        // mes (default)
        const mes = input.mes ?? now.getMonth() + 1;
        const ano = input.ano ?? now.getFullYear();
        const lastDay = new Date(ano, mes, 0).getDate();
        di = input.dataInicio ?? `${ano}-${pad(mes)}-01`;
        df = input.dataFim ?? `${ano}-${pad(mes)}-${pad(lastDay)}`;
      }

      // Buscar somente propostas não vendidas: o cache padrão cobre 45 dias para sustentar
      // o preset mensal completo. A chamada ao MubiSys usa status=ABERTO; depois, o filtro
      // mantém apenas "em aberto", "em andamento" e "pendente", sem estados de venda/fechamento.
      // O cache padrão é mantido quente por um job agendado (ver import no topo do arquivo)
      // — na imensa maioria das vezes esta rota só lê do banco, sem bater no MubiSys.
      const janelaDias = JANELA_ABERTOS_DIAS_PADRAO;
      const cacheKey = CACHE_KEY_ABERTOS_PADRAO;

      const cacheHit = await getCrmAbertosCache(cacheKey);
      // IMPORTANTE: as buscas ao MubiSys rodam sempre sequenciais (nunca em paralelo).
      // Testado: 2 requisições simultâneas já triplicam o tempo por página (4s → 16-18s)
      // e 8 simultâneas fazem TODAS estourarem o timeout de 45s — a API parece serializar
      // por trás. Paralelizar pareceria uma otimização óbvia, mas piora ou quebra tudo.
      const todosAbertos = cacheHit ? cacheHit.itens : await refreshCrmAbertosCache(cacheKey, janelaDias);
      const abertosAtualizadoEm = (cacheHit?.fetchedAt ?? new Date()).toISOString();
      const abertosSyncStatus = await getCrmAbertosSyncStatus(CACHE_KEY_ABERTOS_PADRAO, JANELA_ABERTOS_DIAS_PADRAO);
      const todosPeriodo = await buscarOrcamentosPeriodo(di, df);
      // O cache de abertos é a janela rolante inteira (45 dias por padrão); o período De/Até da tela
      // precisa recortar por data de cadastro, senão "17/09 a 18/09" mostrava todas as
      // abertas dos últimos 45 dias em vez das geradas nesses dois dias.
      const abertos = filtrarPorDiaDeCadastro(todosAbertos, di, df).filter((o: any) => {
        const s = (o.status || "").toLowerCase();
        return s === "em aberto" || s === "em andamento" || s === "pendente";
      });
      const fechados = todosPeriodo.filter((o: any) => {
        const s = (o.status || "").toLowerCase();
        return s === "aprovado" || s === "faturado" || s === "concluido" || s === "concluído";
      });

      // Filtrar por vendedor
      // Se vendedor não informado, retorna TODOS (não filtra por usuário logado)
      const vendedorFiltro = input.vendedor ?? "";
      const filtrar = (list: any[]) =>
        vendedorFiltro
          ? list.filter(o => (o.vendedor || "").toLowerCase().includes(vendedorFiltro.toLowerCase()))
          : list;

      const propostasAbertas = filtrar(abertos);
      const propostasFechadas = filtrar(fechados);

      // Buscar contatos registrados para essas propostas
      const idsAbertos = propostasAbertas.map((o: any) => String(o.id));
      const db = (await getDb())!;
      // Buscar contatos de todas as propostas abertas (sem filtro de vendedor no DB)
      const contatosDb = idsAbertos.length > 0
        ? await db.select().from(crmContatos)
            .orderBy(desc(crmContatos.contatadoEm))
        : [];

      // Mapear contatos por orcamentoId
      const contatosPorOrc: Record<string, CrmContato[]> = {};
      for (const c of contatosDb) {
        if (!contatosPorOrc[c.orcamentoId]) contatosPorOrc[c.orcamentoId] = [];
        contatosPorOrc[c.orcamentoId].push(c);
      }

      // Enriquecer propostas abertas com dados de follow-up
      const propostas = propostasAbertas.map((o: any) =>
        enriquecerPropostaComContatos(o, contatosPorOrc[String(o.id)] ?? [])
      );

      // Estatísticas do mês
      const totalFechado = propostasFechadas.reduce((s: number, o: any) => s + parseFloat(o.valor_total ?? "0"), 0);
      const qtdFechadas = propostasFechadas.length;

      // Propostas de ontem (para mensagem motivacional)
      const ontem = new Date();
      ontem.setDate(ontem.getDate() - 1);
      const ontemStr = `${ontem.getFullYear()}-${pad(ontem.getMonth() + 1)}-${pad(ontem.getDate())}`;
      const propostasOntem = propostasAbertas.filter((o: any) =>
        (o.data_cadastro ?? "").startsWith(ontemStr)
      ).length + propostasFechadas.filter((o: any) =>
        (o.data_aprovacao ?? "").startsWith(ontemStr)
      ).length;

      // Pendentes de follow-up (abertas sem 2 contatos)
      const pendentesFollowup = propostas.filter(p => p.qtdContatos < 2).length;

      // Extrair telefone direto do campo cliente_contato (array embutido no orçamento)
      const telefonesMap: Record<string, string> = {};
      for (const o of propostasAbertas) {
        const contatos: any[] = Array.isArray(o.cliente_contato) ? o.cliente_contato : [];
        const tel = contatos.find((c: any) => c.celular || c.telefone);
        if (tel) telefonesMap[String(o.id)] = tel.celular || tel.telefone;
      }
      // Contador de contatos feitos hoje
      const hoje = new Date();
      const hojeStr = `${hoje.getFullYear()}-${pad(hoje.getMonth()+1)}-${pad(hoje.getDate())}`;
      const contatosHoje = contatosDb.filter(c => {
        const d = new Date(c.contatadoEm);
        return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}` === hojeStr;
      }).length;
      // Buscar propostas perdidas (excluídas manualmente)
      const perdidasDb = await db.select({ orcamentoId: crmContatos.orcamentoId })
        .from(crmContatos)
        .where(
          vendedorFiltro
            ? sql`${crmContatos.vendedor} = ${vendedorFiltro} AND ${crmContatos.canal} = 'perdida'`
            : sql`${crmContatos.canal} = 'perdida'`
        );
      const perdidasSet = new Set(perdidasDb.map(p => p.orcamentoId));
      const propostasFiltradas = propostas.filter(p => !perdidasSet.has(p.id));
      // Overrides manuais são indexados pela mesma chave normalizada usada pelo
      // mapa de compras e pelo modelo. A classificação padrão usa somente compras válidas.
      const overrideMap = new Map<string, { id: number; status: "recorrente" | "novo" }>();
      try {
        const overrides = await db.select().from(clienteOverrides);
        for (const ov of overrides) {
          const chave = normalizeEmpresaKey(ov.empresa || ov.empresaOriginal || "");
          if (chave) overrideMap.set(chave, { id: ov.id, status: ov.status });
        }
      } catch {
        // Se a tabela de overrides estiver indisponível, a classificação usa as compras válidas.
      }
      // O score é específico de cada proposta e é reajustado a partir dos
      // desfechos históricos: ticket, idade da empresa (quando vinculada ao
      // CNPJ), recência/frequência/valor de compras, coorte e região conhecida
      // até a data da proposta. O modelo é recalibrado em memória a cada 30 min.
      // Só propostas decididas entram no treino; a lista do CRM continua vindo
      // exclusivamente do cache de propostas abertas do MubiSys.
      let mapaConversao: Awaited<ReturnType<typeof construirMapaConversaoClientes>> | null = null;
      let modeloProbabilidade: Awaited<ReturnType<typeof construirModeloProbabilidadeCrm>> | null = null;
      try {
        mapaConversao = await construirMapaConversaoClientes(db);
        modeloProbabilidade = await construirModeloProbabilidadeCrm(db);
      } catch {
        mapaConversao = null;
        modeloProbabilidade = null;
      }
      // Mapear números de orçamentos de todos os orçamentos abertos por cliente (para unir com o histórico)
      const orcsAbertosPorCliente = new Map<string, Set<string>>();
      for (const o of todosAbertos) {
        const clienteRaw = o.cliente;
        const nome = typeof clienteRaw === "object" && clienteRaw !== null
          ? (clienteRaw as any)?.nome ?? (clienteRaw as any)?.razao_social ?? String(clienteRaw)
          : String(clienteRaw ?? o.empresa ?? "");
        const chave = normalizeEmpresaKey(nome);
        if (!chave) continue;
        const num = String(o.sequencial_orcamento ?? o.numero ?? o.id ?? "");
        if (!num) continue;
        let s = orcsAbertosPorCliente.get(chave);
        if (!s) {
          s = new Set<string>();
          orcsAbertosPorCliente.set(chave, s);
        }
        s.add(num);
      }

      // Enriquecer com telefone e clienteNovo
      const segmentosProbabilidadePorProposta = new Map<string, ReturnType<typeof calcularProbabilidadeCrmAprendida>["segmentos"]>();
      const propostasComTelefone = propostasFiltradas.map(p => {
        const telefone = telefonesMap[p.id] ?? null;
        const orc = propostasAbertas.find((o: any) => String(o.id) === p.id);
        // Extrair nome do cliente do orçamento
        // Na API MubiSys: 'empresa' = empresa emissora (RADRA), 'cliente' = cliente do orçamento
        const clienteRaw = orc?.cliente;
        const empresaRaw = orc?.empresa; // emissora — não usar para exibir
        const nomeCliente = typeof clienteRaw === "object" && clienteRaw !== null
          ? (clienteRaw as any)?.nome ?? (clienteRaw as any)?.razao_social ?? String(clienteRaw)
          : String(clienteRaw ?? empresaRaw ?? "");
        const clienteKey = normalizeEmpresaKey(nomeCliente || "");
        const conversaoCliente = mapaConversao?.porCliente.get(clienteKey);
        const qtdComprasCliente = conversaoCliente?.qtdCompras ?? 0;
        // Verificar override manual: "recorrente" exclui estrela; "novo" força estrela
        const override = overrideMap.get(clienteKey);
        const overrideStatus = override?.status;
        const isNovoByHistory = mapaConversao !== null && qtdComprasCliente === 0;
        const clienteNovo = overrideStatus === "recorrente" ? false
          : overrideStatus === "novo" ? true
          : isNovoByHistory;
        // cliente_endereco vem no próprio orçamento (confirmado em produção, 12/09/2026) —
        // mesmo formato do endereço em MubiSysOS, apesar de não estar no tipo MubiSysOrcamento.
        // normalizarUf rejeita lixo (variações, texto vazio) — melhor null do que uma UF inválida.
        const enderecoCliente = Array.isArray((orc as any)?.cliente_endereco)
          ? (orc as any).cliente_endereco[0]
          : (orc as any)?.cliente_endereco ?? null;
        const estadoCliente: string | null = normalizarUf(enderecoCliente?.estado);
        const cidadeCliente = typeof enderecoCliente?.cidade === "string"
          ? enderecoCliente.cidade.trim() || null
          : null;
        const regiaoCliente = estadoCliente ? (UF_PARA_REGIAO[estadoCliente] ?? null) : null;
        const clienteIdRaw = Number(orc?.cliente_id ?? (p as any).clienteId);
        const clienteId = Number.isInteger(clienteIdRaw) && clienteIdRaw > 0 ? clienteIdRaw : null;
        const ultimaCompraPorId = clienteId ? mapaConversao?.porClienteId.get(clienteId) ?? null : null;
        const ultimaCompraPorNome = conversaoCliente?.ultimaCompra ?? null;
        const ultimaCompra = !ultimaCompraPorId ? ultimaCompraPorNome
          : !ultimaCompraPorNome || ultimaCompraPorId > ultimaCompraPorNome ? ultimaCompraPorId
          : ultimaCompraPorNome;
        // Só faz sentido "dias sem comprar" para quem já comprou alguma vez —
        // cliente novo não tem essa métrica (ver clienteNovo acima).
        const diasSemComprar = ultimaCompra
          ? Math.floor((Date.now() - ultimaCompra.getTime()) / (1000 * 60 * 60 * 24))
          : null;
        const ultimaCompraEm = ultimaCompra?.toISOString() ?? null;
        const orcsHist = conversaoCliente?.orcNumeros ?? new Set<string>();
        const orcsAbertos = clienteKey ? orcsAbertosPorCliente.get(clienteKey) ?? new Set<string>() : new Set<string>();
        const todosOrcsDoCliente = new Set<string>([...orcsHist, ...orcsAbertos]);
        // Mesmo orçamento: o histórico (e os abertos) identificam pelo sequencial; o id interno
        // do MubiSys só vale quando não há sequencial — somar os dois contava a proposta em dobro.
        const numeroDestaProposta = p.sequencial ? String(p.sequencial) : (p.id ? String(p.id) : "");
        if (numeroDestaProposta) todosOrcsDoCliente.add(numeroDestaProposta);
        const totalCotacoes = Math.max(1, todosOrcsDoCliente.size);

        // Conversão = orçamentos fechados ÷ orçamentos, os dois do histórico de orçamentos.
        const orcamentosFechados = Math.min(conversaoCliente?.orcamentosFechados ?? 0, totalCotacoes);
        const taxaConversao = calcularTaxaConversaoCliente(totalCotacoes, orcamentosFechados, conversaoCliente?.totalOrcamentos ?? 0);

        const calculoProbabilidade = modeloProbabilidade
          ? calcularProbabilidadeCrmAprendida({
              modelo: modeloProbabilidade,
              nomeCliente,
              valorProposta: p.valor,
              dataProposta: p.dataCriacao,
              numeroProposta: p.sequencial,
              regiaoCliente: estadoCliente,
              taxaConversaoClientePct: taxaConversao,
            })
          : { probabilidade: null as number | null, explicacao: [] as string[], segmentos: null };
        // Defesa final: evita score alto se a classificação atual do CRM sabe que
        // não há compra válida anterior, mesmo quando o modelo usa outra coorte.
        const probabilidadeCompra = limitarScoreCrmClienteNovo(calculoProbabilidade.probabilidade, clienteNovo);
        const probabilidadeExplicacao = calculoProbabilidade.probabilidade !== null
          && probabilidadeCompra !== null
          && probabilidadeCompra < calculoProbabilidade.probabilidade
          ? [...calculoProbabilidade.explicacao, `Teto final de segurança: cliente novo limitado a ${CRM_PROBABILITY_NEW_CUSTOMER_MAX_PCT}%.`]
          : calculoProbabilidade.explicacao;
        const segmentosProbabilidade = calculoProbabilidade.segmentos;
        if (segmentosProbabilidade) segmentosProbabilidadePorProposta.set(p.id, segmentosProbabilidade);

        return { ...p, telefone, nomeCliente, nomeContato: p.nomeContato ?? "", clienteNovo, clienteOverrideStatus: overrideStatus ?? null, clienteOverrideId: override?.id ?? null, probabilidadeCompra, probabilidadeExplicacao, qtdComprasCliente, totalCompras: qtdComprasCliente, diasSemComprar, ultimaCompraEm, totalCotacoes, orcamentosFechados, taxaConversao, orcamentosDesde: mapaConversao?.orcamentosDesde ?? null, cidadeCliente, estadoCliente, regiaoCliente };
      });

      // Primeira probabilidade entregue ao CRM por proposta. Snapshot imutável:
      // permite medir depois contra ganho/perda sincronizado, sem guardar nome ou CNPJ.
      // A falha de gravação não pode impedir a tela operacional de abrir.
      if (modeloProbabilidade) {
        try {
          const snapshots = propostasComTelefone.flatMap((proposta) => {
            const orcNumero = String(proposta.sequencial ?? "").trim();
            const segmentos = segmentosProbabilidadePorProposta.get(proposta.id);
            if (!orcNumero || proposta.probabilidadeCompra == null || !segmentos) return [];
            const dataProposta = parseDate(proposta.dataCriacao);
            return [{
              orcNumero,
              mubisysOrcamentoId: String(proposta.id ?? "").trim() || null,
              dataProposta,
              probabilidadePct: proposta.probabilidadeCompra,
              modeloVersao: CRM_PROBABILITY_MODEL_VERSION,
              valorProposta: String(proposta.valor ?? 0),
              faixaTicket: segmentos.faixaTicket,
              faixaIdadeEmpresa: segmentos.faixaIdadeEmpresa,
              coorteCliente: segmentos.coorteCliente,
              faixaRecenciaCompra: segmentos.faixaRecenciaCompra,
              regiao: segmentos.regiao,
              comprasUltimos12m: segmentos.comprasUltimos12m,
              valorComprasUltimos12m: String(segmentos.valorComprasUltimos12m),
              vendedor: proposta.vendedor || null,
            }];
          });
          if (snapshots.length) {
            await db.insert(crmProbabilidadePrevisoes).values(snapshots).onConflictDoUpdate({
              target: crmProbabilidadePrevisoes.orcNumero,
              set: { mubisysOrcamentoId: sql`excluded.mubisys_orcamento_id` },
            });
          }
        } catch (error) {
          console.error("[CRM-PROBABILIDADE] Snapshot não registrado:", safeErrorType(error));
        }
      }
      return {
        propostas: propostasComTelefone.sort((a, b) => a.qtdContatos - b.qtdContatos || b.diasAberto - a.diasAberto),
        abertosAtualizadoEm,
        abertosSyncStatus,
        modeloProbabilidade: modeloProbabilidade ? {
          status: modeloProbabilidade.nTreino < CRM_PROBABILITY_MIN_TRAINING_EXAMPLES
            ? "amostra_insuficiente"
            : modeloProbabilidade.modelo.calibrador
              ? "disponivel"
              : "calibracao_indisponivel",
          metodo: "regressão logística com calibração temporal e sinais RFM/coorte",
          propostasTreinoAte: modeloProbabilidade.ultimaPropostaTreino?.toISOString() ?? null,
          propostasHistoricoAte: modeloProbabilidade.ultimaPropostaHistorico?.toISOString() ?? null,
          propostasTreino: modeloProbabilidade.nTreino,
          propostasHistoricoSemDesfecho: modeloProbabilidade.propostasHistoricoSemDesfecho,
          taxaGeral: modeloProbabilidade.taxaGeral,
          clientesComIdadeCnpj: modeloProbabilidade.coberturaIdadeEmpresarial.clientesComIdade,
          clientesHistoricos: modeloProbabilidade.coberturaIdadeEmpresarial.clientesHistoricos,
          propostasComIdadeCnpj: modeloProbabilidade.coberturaIdadeEmpresarial.propostasComIdade,
          previsoesUsadasNaCalibracao: modeloProbabilidade.modelo.calibrador?.n ?? 0,
          calibracaoNovosClientesDisponivel: modeloProbabilidade.modelo.calibradorSemCompras !== null,
          previsoesUsadasNaCalibracaoNovosClientes: modeloProbabilidade.modelo.calibradorSemCompras?.n ?? 0,
        } : { status: "indisponivel", propostasTreino: 0 },
        stats: {
          totalAberto: propostasComTelefone.length,
          totalFechado: qtdFechadas,
          valorFechado: totalFechado,
          pendentesFollowup,
          propostasOntem,
          contatosHoje,
          semContato: propostasComTelefone.filter(p => p.qtdContatos === 0).length,
          com1Contato: propostasComTelefone.filter(p => p.qtdContatos === 1).length,
          com2Contatos: propostasComTelefone.filter(p => p.qtdContatos >= 2).length,
          urgente: propostasComTelefone.filter(p => p.janela === "urgente").length,
          atencao: propostasComTelefone.filter(p => p.janela === "atencao").length,
          risco: propostasComTelefone.filter(p => p.janela === "risco").length,
          critico: propostasComTelefone.filter(p => p.janela === "critico").length,
        },
      };
    }),

  getDesempenhoProbabilidade: protectedProcedure
    .input(z.object({ dias: z.enum(["30", "60", "90", "180", "365"]).default("90") }))
    .query(async ({ input }) => {
      const db = (await getDb())!;
      const dias = Number(input.dias);
      let trackingDisponivel = true;
      let rows: Array<{
        orcNumero: string;
        exibidaEm: Date;
        probabilidadePct: number;
        valorProposta: string;
        modeloVersao: string;
        vendedor: string | null;
        faixaTicket: string;
        faixaIdadeEmpresa: string;
        coorteCliente: string;
        faixaRecenciaCompra: string;
        regiao: string;
        comprasUltimos12m: number;
        valorComprasUltimos12m: string;
        statusNoHistorico: string | null;
        existeNoHistorico: string | null;
      }> = [];
      try {
        rows = await db.select({
          orcNumero: crmProbabilidadePrevisoes.orcNumero,
          exibidaEm: crmProbabilidadePrevisoes.exibidaEm,
          probabilidadePct: crmProbabilidadePrevisoes.probabilidadePct,
          valorProposta: crmProbabilidadePrevisoes.valorProposta,
          modeloVersao: crmProbabilidadePrevisoes.modeloVersao,
          vendedor: crmProbabilidadePrevisoes.vendedor,
          faixaTicket: crmProbabilidadePrevisoes.faixaTicket,
          faixaIdadeEmpresa: crmProbabilidadePrevisoes.faixaIdadeEmpresa,
          coorteCliente: crmProbabilidadePrevisoes.coorteCliente,
          faixaRecenciaCompra: crmProbabilidadePrevisoes.faixaRecenciaCompra,
          regiao: crmProbabilidadePrevisoes.regiao,
          comprasUltimos12m: crmProbabilidadePrevisoes.comprasUltimos12m,
          valorComprasUltimos12m: crmProbabilidadePrevisoes.valorComprasUltimos12m,
          statusNoHistorico: historicoOrcamentos.status,
          existeNoHistorico: historicoOrcamentos.orcNumero,
        }).from(crmProbabilidadePrevisoes)
          .leftJoin(historicoOrcamentos, eq(crmProbabilidadePrevisoes.orcNumero, historicoOrcamentos.orcNumero))
          .orderBy(desc(crmProbabilidadePrevisoes.exibidaEm));
      } catch (error) {
        trackingDisponivel = false;
        console.error("[CRM-PROBABILIDADE] Histórico de previsões indisponível:", safeErrorType(error));
      }

      const previsoes = rows.map((row) => ({
        orcNumero: row.orcNumero,
        exibidaEm: row.exibidaEm,
        probabilidadePct: row.probabilidadePct,
        valorProposta: Number(row.valorProposta) || 0,
        modeloVersao: row.modeloVersao,
        vendedor: row.vendedor,
        faixaTicket: row.faixaTicket,
        faixaIdadeEmpresa: row.faixaIdadeEmpresa,
        coorteCliente: row.coorteCliente,
        faixaRecenciaCompra: row.faixaRecenciaCompra,
        regiao: row.regiao,
        comprasUltimos12m: row.comprasUltimos12m,
        valorComprasUltimos12m: Number(row.valorComprasUltimos12m) || 0,
        desfecho: classificarDesfechoExplicito(row.statusNoHistorico),
        statusNoHistorico: row.statusNoHistorico,
        existeNoHistorico: row.existeNoHistorico !== null,
      }));
      const propostasComerciais = await db.select({
        orcNumero: historicoOrcamentos.orcNumero,
        dataCadastro: historicoOrcamentos.dataCadastro,
        status: historicoOrcamentos.status,
        valor: historicoOrcamentos.total,
      }).from(historicoOrcamentos).then(orcamentos => orcamentos.flatMap(row => {
        if (!row.orcNumero?.trim()) return [];
        const dataLocal = parseDataFlexivel(row.dataCadastro);
        if (!dataLocal) return [];
        const dataCadastro = new Date(Date.UTC(dataLocal.getFullYear(), dataLocal.getMonth(), dataLocal.getDate()));
        return [{
          dataCadastro,
          desfecho: classificarDesfechoExplicito(row.status),
          valorProposta: Number(row.valor) || 0,
        }];
      })).catch(error => {
        console.error("[CRM-PROBABILIDADE] Histórico comercial indisponível:", safeErrorType(error));
        return [];
      });
      const painelConversaoComercial = construirPainelConversaoComercial({ propostas: propostasComerciais });
      const marcosComerciais = await db.select({
        id: crmAtividadeLog.id,
        realizadaEm: crmAtividadeLog.realizadaEm,
        vendedor: crmAtividadeLog.vendedor,
        detalhe: crmAtividadeLog.detalhe,
      }).from(crmAtividadeLog)
        .where(eq(crmAtividadeLog.acao, "marcoMudancaComercial"))
        .orderBy(desc(crmAtividadeLog.realizadaEm))
        .limit(30)
        .then(rows => rows.map(row => {
          const [titulo = "Mudança comercial", ...detalhe] = (row.detalhe ?? "").split("\n");
          const dataMarco = row.realizadaEm;
          const inicioMarco = new Date(Date.UTC(dataMarco.getUTCFullYear(), dataMarco.getUTCMonth(), dataMarco.getUTCDate()));
          const agora = new Date();
          const hojeUtc = new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), agora.getUTCDate()));
          const diasJanela = Math.max(0, Math.min(30, Math.floor((hojeUtc.getTime() - inicioMarco.getTime()) / 86400000)));
          const inicioAntes = new Date(inicioMarco.getTime() - diasJanela * 86400000);
          const fimDepois = new Date(inicioMarco.getTime() + diasJanela * 86400000);
          const antes = calcularMetricasConversaoComercial(propostasComerciais.filter(p => p.dataCadastro >= inicioAntes && p.dataCadastro < inicioMarco));
          const depois = calcularMetricasConversaoComercial(propostasComerciais.filter(p => p.dataCadastro >= inicioMarco && p.dataCadastro < fimDepois));
          const comparavel = diasJanela === 30 && antes.decididas >= 30 && depois.decididas >= 30;
          const diferencaConversaoPp = antes.conversaoRealPct != null && depois.conversaoRealPct != null
            ? depois.conversaoRealPct - antes.conversaoRealPct
            : null;
          return {
            id: row.id,
            realizadaEm: dataMarco.toISOString(),
            titulo,
            detalhe: detalhe.join("\n"),
            registradoPor: row.vendedor,
            diasJanela,
            janelaCompleta: diasJanela === 30,
            antes: { resolvidas: antes.decididas, conversaoRealPct: antes.conversaoRealPct },
            depois: { resolvidas: depois.decididas, conversaoRealPct: depois.conversaoRealPct },
            diferencaConversaoPp,
            leitura: !comparavel ? "amostra_insuficiente" : diferencaConversaoPp! > 1 ? "melhorando" : diferencaConversaoPp! < -1 ? "piorando" : "mantido",
          };
        }))
        .catch(error => {
          console.error("[CRM-PROBABILIDADE] Marcos comerciais indisponíveis:", safeErrorType(error));
          return [];
        });
      const modelo = await construirModeloProbabilidadeCrm(db).catch(() => null);
      const modeloAtual = modelo ? {
        versao: CRM_PROBABILITY_MODEL_VERSION,
        status: modelo.nTreino < CRM_PROBABILITY_MIN_TRAINING_EXAMPLES
          ? "amostra_insuficiente"
          : modelo.modelo.calibrador === null
            ? "calibracao_indisponivel"
            : "disponivel",
        propostasTreino: modelo.nTreino,
        calibracaoTemporalDisponivel: modelo.modelo.calibrador !== null,
        previsoesUsadasNaCalibracao: modelo.modelo.calibrador?.n ?? 0,
        calibracaoNovosClientesDisponivel: modelo.modelo.calibradorSemCompras !== null,
        previsoesUsadasNaCalibracaoNovosClientes: modelo.modelo.calibradorSemCompras?.n ?? 0,
        ultimaPropostaTreino: modelo.ultimaPropostaTreino?.toISOString() ?? null,
        ultimaPropostaHistorico: modelo.ultimaPropostaHistorico?.toISOString() ?? null,
        propostasHistoricoSemDesfecho: modelo.propostasHistoricoSemDesfecho,
        taxaGeralPct: modelo.taxaGeral * 100,
        coberturaIdade: modelo.coberturaIdadeEmpresarial,
        coberturaHistoricoOs: {
          registrosSincronizados: modelo.coberturaHistoricoOs.registrosSincronizados,
          comprasValidas: modelo.coberturaHistoricoOs.comprasValidas,
          comUf: modelo.coberturaHistoricoOs.comUf,
          semUf: modelo.coberturaHistoricoOs.semUf,
          primeiraCompra: modelo.coberturaHistoricoOs.primeiraCompra?.toISOString() ?? null,
          ultimaCompra: modelo.coberturaHistoricoOs.ultimaCompra?.toISOString() ?? null,
          porRegiao: modelo.coberturaHistoricoOs.porRegiao,
        },
        conversaoHistoricaPorRegiao: modelo.conversaoHistoricaPorRegiao,
      } : null;
      return {
        painel: construirPainelProbabilidade({ previsoes, dias }),
        painelConversaoComercial,
        modelo: modeloAtual,
        marcosComerciais,
        benchmarkHistorico: CRM_PROBABILITY_BACKTEST_BASELINE,
        trackingDisponivel,
      };
    }),

  registrarMarcoMudancaComercial: protectedProcedure
    .input(z.object({
      titulo: z.string().trim().min(3).max(120),
      detalhe: z.string().trim().max(380).optional().default(""),
      data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = (await getDb())!;
      const realizadaEm = new Date(`${input.data}T12:00:00.000Z`);
      if (
        !Number.isFinite(realizadaEm.getTime()) ||
        realizadaEm.toISOString().slice(0, 10) !== input.data ||
        input.data > new Date().toISOString().slice(0, 10)
      ) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Data da mudança inválida." });
      }
      const vendedor = ctx.user?.name ?? "Usuário CRM";
      await db.insert(crmAtividadeLog).values({
        vendedor,
        localUserId: ctx.user?.id ?? null,
        acao: "marcoMudancaComercial",
        orcamentoId: null,
        empresa: null,
        detalhe: `${input.titulo}${input.detalhe ? `\n${input.detalhe}` : ""}`,
        realizadaEm,
        turno: calcTurno(realizadaEm),
      });
      return { ok: true };
    }),
  // Desfazer contato registrado
  desfazarContato: protectedProcedure
    .input(z.object({
      orcamentoId: z.string(),
      data: z.string(), // ISO string da data do contato a remover
    }))
    .mutation(async ({ ctx, input }) => {
      const db = (await getDb())!;
      const todos = await db.select().from(crmContatos)
        .where(eq(crmContatos.orcamentoId, input.orcamentoId))
        .orderBy(desc(crmContatos.contatadoEm));
      const dataAlvo = new Date(input.data);
      const alvo = todos.find(c => {
        const d = new Date(c.contatadoEm);
        return d.getFullYear() === dataAlvo.getFullYear() &&
          d.getMonth() === dataAlvo.getMonth() &&
          d.getDate() === dataAlvo.getDate();
      });
      if (!alvo) throw new TRPCError({ code: "NOT_FOUND", message: "Contato não encontrado para essa data." });
      await db.delete(crmContatos).where(eq(crmContatos.id, alvo.id));
      const vendedor = ctx.user?.name ?? "desconhecido";
      await logAtividade(ctx, { vendedor, acao: "desfazarContato", orcamentoId: input.orcamentoId, detalhe: `contato de ${input.data} removido` });
      return { ok: true };
    }),
  // Alterar a resposta de um contato já registrado (ex.: estava "aguardando_resposta"
  // e o cliente respondeu). Atualiza o mesmo registro em vez de apagar e recriar —
  // não consome uma nova vaga de contato (máximo 2 por proposta em registrarContato).
  alterarContato: protectedProcedure
    .input(z.object({
      orcamentoId: z.string(),
      data: z.string(), // ISO string da data do contato a alterar (mesmo lookup de desfazarContato)
      canal: z.enum(["nao_retornou", "esperando_cliente", "relacionamento", "garantiu_fechamento", "aguardando_resposta"]),
      observacao: z.string().nullable().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = (await getDb())!;
      const todos = await db.select().from(crmContatos)
        .where(eq(crmContatos.orcamentoId, input.orcamentoId))
        .orderBy(desc(crmContatos.contatadoEm));
      const dataAlvo = new Date(input.data);
      const alvo = todos.find(c => {
        const d = new Date(c.contatadoEm);
        return d.getFullYear() === dataAlvo.getFullYear() &&
          d.getMonth() === dataAlvo.getMonth() &&
          d.getDate() === dataAlvo.getDate();
      });
      if (!alvo) throw new TRPCError({ code: "NOT_FOUND", message: "Contato não encontrado para essa data." });
      await db.update(crmContatos)
        .set({ canal: input.canal as any, observacao: input.observacao ?? null })
        .where(eq(crmContatos.id, alvo.id));
      const vendedor = ctx.user?.name ?? "desconhecido";
      await logAtividade(ctx, { vendedor, acao: "alterarContato", orcamentoId: input.orcamentoId, detalhe: `canal alterado para ${input.canal} (contato de ${input.data})` });
      return { ok: true };
    }),
  // Marcar proposta como ganha
  marcarGanha: protectedProcedure
    .input(z.object({ orcamentoId: z.string(), vendedor: z.string(), empresa: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const db = (await getDb())!;
      // Registra como contato com canal 'garantiu_fechamento' para histórico
      const existing = await db.select().from(crmContatos)
        .where(sql`${crmContatos.orcamentoId} = ${input.orcamentoId} AND ${crmContatos.canal} = 'garantiu_fechamento'`)
        .limit(1);
      if (existing.length === 0) {
        const numeroContato = await numeroContatoParaStatusFinal(db, input.orcamentoId);
        await db.insert(crmContatos).values({
          orcamentoId: input.orcamentoId,
          vendedor: input.vendedor,
          empresa: input.empresa,
          numeroContato,
          canal: "garantiu_fechamento" as any,
          observacao: "Proposta marcada como ganha",
        } as any);
      }
      await logAtividade(ctx, { vendedor: input.vendedor, acao: "marcarGanha", orcamentoId: input.orcamentoId, empresa: input.empresa });
      return { ok: true };
    }),

  // Marcar proposta como perdida
  marcarPerdida: protectedProcedure
    .input(z.object({ orcamentoId: z.string(), vendedor: z.string(), empresa: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const db = (await getDb())!;
      // Verifica se já existe
      const existing = await db.select().from(crmContatos)
        .where(sql`${crmContatos.orcamentoId} = ${input.orcamentoId} AND ${crmContatos.canal} = 'perdida'`)
        .limit(1);
      if (existing.length === 0) {
        const numeroContato = await numeroContatoParaStatusFinal(db, input.orcamentoId);
        await db.insert(crmContatos).values({
          orcamentoId: input.orcamentoId,
          vendedor: input.vendedor,
          empresa: input.empresa,
          numeroContato,
          canal: "perdida" as "whatsapp",
          observacao: "Proposta marcada como perdida",
        } as any);
      }
      await logAtividade(ctx, { vendedor: input.vendedor, acao: "descartar", orcamentoId: input.orcamentoId, empresa: input.empresa, detalhe: "proposta marcada como perdida" });
      return { ok: true };
    }),

  // Mensagem motivacional via Gemini
  getMensagemMotivacional: protectedProcedure
    .input(z.object({
      propostasOntem: z.number(),
      pendentesFollowup: z.number(),
      nomeVendedor: z.string(),
    }))
    .query(async ({ input }) => {
      const promptTemplate = MOTIVACIONAL_PROMPTS[Math.floor(Math.random() * MOTIVACIONAL_PROMPTS.length)];
      const prompt = promptTemplate
        .replace("{propostas}", String(input.propostasOntem))
        .replace("{pendentes}", String(input.pendentesFollowup));

      try {
        const resp: any = await invokeLLM({
          messages: [
            { role: "system", content: `Você é um coach de vendas motivacional. Responda APENAS com a mensagem, sem aspas, sem prefixo. Personalize para ${input.nomeVendedor}.` },
            { role: "user", content: prompt },
          ],
        });
        const msg = resp?.choices?.[0]?.message?.content ?? "";
        return { mensagem: msg.trim() };
      } catch {
        return { mensagem: `${input.nomeVendedor}, você tem ${input.pendentesFollowup} propostas esperando seu contato. Cada ligação pode ser o fechamento que falta! 🚀` };
      }
    }),

  // Registrar contato
  registrarContato: protectedProcedure
    .input(z.object({
      orcamentoId: z.string(),
      empresa: z.string(),
      vendedor: z.string(),
      canal: z.enum(["nao_retornou", "esperando_cliente", "relacionamento", "garantiu_fechamento", "aguardando_resposta"]),
      observacao: z.string().nullable().optional(),
      dataContato: z.string().optional(), // ISO string da data clicada
    }))
    .mutation(async ({ ctx, input }) => {
      const db = (await getDb())!;
      // Determinar número do contato (1 ou 2) baseado em quantos já existem
      const existentes = await db.select().from(crmContatos)
        .where(and(
          eq(crmContatos.orcamentoId, input.orcamentoId),
          sql`${crmContatos.canal} NOT IN ('perdida', 'garantiu_fechamento')`,
        ));
      const numeroContato = existentes.length + 1;
      if (numeroContato > 2) {
        throw new TRPCError({ code: "CONFLICT", message: "Máximo de 2 contatos já registrados para esta proposta." });
      }
      const contatadoEm = input.dataContato ? new Date(input.dataContato) : new Date();
      await db.insert(crmContatos).values({
        orcamentoId: input.orcamentoId,
        vendedor: input.vendedor,
        empresa: input.empresa,
        numeroContato,
        canal: input.canal as any,
        observacao: input.observacao ?? null,
        contatadoEm,
      } as any);
      // Determinar faixa com base na data de criação do orçamento (diasCriado)
      // O frontend passa o orcamentoId; a faixa é calculada no log pelo painel de auditoria
      await logAtividade(ctx, {
        vendedor: input.vendedor,
        acao: "registrarContato",
        orcamentoId: input.orcamentoId,
        empresa: input.empresa,
        detalhe: `canal=${input.canal} contato#${numeroContato}`,
      });
      return { ok: true };
    }),

  // Buscar/salvar meta do vendedor
  getMeta: protectedProcedure
    .input(z.object({ vendedor: z.string(), mes: z.number(), ano: z.number() }))
    .query(async ({ input }) => {
      const db = (await getDb())!;
      const rows = await db.select().from(crmMetas)
        .where(and(
          eq(crmMetas.vendedor, input.vendedor),
          eq(crmMetas.mes, input.mes),
          eq(crmMetas.ano, input.ano),
        ));
      return rows[0] ?? null;
    }),

  saveMeta: protectedProcedure
    .input(z.object({
      vendedor: z.string(),
      mes: z.number(),
      ano: z.number(),
      metaValor: z.number(),
      metaQtdOs: z.number(),
    }))
    .mutation(async ({ input }) => {
      const db = (await getDb())!;
      const existing = await db.select().from(crmMetas)
        .where(and(
          eq(crmMetas.vendedor, input.vendedor),
          eq(crmMetas.mes, input.mes),
          eq(crmMetas.ano, input.ano),
        ));
      if (existing.length > 0) {
        await db.update(crmMetas)
          .set({ metaValor: String(input.metaValor), metaQtdOs: input.metaQtdOs })
          .where(eq(crmMetas.id, existing[0].id));
      } else {
        await db.insert(crmMetas).values({
          vendedor: input.vendedor,
          mes: input.mes,
          ano: input.ano,
          metaValor: String(input.metaValor),
          metaQtdOs: input.metaQtdOs,
        });
      }
      return { ok: true };
    }),

  // Visão do diretor: todos os vendedores
  getVendedores: protectedProcedure.query(async () => {
    const now = new Date();
    const mes = now.getMonth() + 1;
    const ano = now.getFullYear();
    const pad = (n: number) => String(n).padStart(2, "0");
    const lastDay = new Date(ano, mes, 0).getDate();
    const di = `${ano}-${pad(mes)}-01`;
    const df = `${ano}-${pad(mes)}-${pad(lastDay)}`;
    // Mesma chave de cache de getPropostas (CACHE_KEY_ABERTOS_PADRAO) — é exatamente a
    // mesma busca (status=ABERTO, últimos 45 dias), então reaproveita a mesma linha em vez de
    // duplicar a busca/gravação no MubiSys.
    const cacheHit = await getCrmAbertosCache(CACHE_KEY_ABERTOS_PADRAO);
    const todosAbertos = cacheHit ? cacheHit.itens : await refreshCrmAbertosCache(CACHE_KEY_ABERTOS_PADRAO, JANELA_ABERTOS_DIAS_PADRAO);
    const todosPeriodo = await buscarOrcamentosPeriodo(di, df);
    const abertos = todosAbertos.filter((o: any) => { const s = (o.status||"").toLowerCase(); return s==="em aberto"||s==="em andamento"||s==="pendente"; });
    const fechados = todosPeriodo.filter((o: any) => { const s = (o.status||"").toLowerCase(); return s==="aprovado"||s==="faturado"||s==="concluido"||s==="concluído"; });

    // Agrupar por vendedor
    const vendedores: Record<string, { abertos: number; valorAberto: number; fechados: number; valorFechado: number }> = {};
    for (const o of abertos as any[]) {
      const v = o.vendedor || "Sem Vendedor";
      if (!vendedores[v]) vendedores[v] = { abertos: 0, valorAberto: 0, fechados: 0, valorFechado: 0 };
      vendedores[v].abertos++;
      vendedores[v].valorAberto += parseFloat(o.valor_total ?? "0");
    }
    for (const o of fechados as any[]) {
      const v = o.vendedor || "Sem Vendedor";
      if (!vendedores[v]) vendedores[v] = { abertos: 0, valorAberto: 0, fechados: 0, valorFechado: 0 };
      vendedores[v].fechados++;
      vendedores[v].valorFechado += parseFloat(o.valor_total ?? "0");
    }

    // Buscar metas do mês
    const db = (await getDb())!;
    const metas = await db.select().from(crmMetas)
      .where(and(eq(crmMetas.mes, mes), eq(crmMetas.ano, ano)));
    const metaMap: Record<string, typeof metas[0]> = {};
    for (const m of metas) metaMap[m.vendedor] = m;

    return Object.entries(vendedores)
      .map(([nome, dados]) => ({
        nome,
        ...dados,
        meta: metaMap[nome] ?? null,
        pctMeta: metaMap[nome]
          ? Math.round((dados.valorFechado / parseFloat(String(metaMap[nome].metaValor))) * 100)
          : null,
      }))
      .sort((a, b) => b.valorFechado - a.valorFechado);
  }),

  // Contatos já registrados de uma proposta
  getContatos: protectedProcedure
    .input(z.object({ orcamentoId: z.string() }))
    .query(async ({ input }) => {
      const db = (await getDb())!;
      return db.select().from(crmContatos)
        .where(eq(crmContatos.orcamentoId, input.orcamentoId))
        .orderBy(crmContatos.numeroContato);
    }),

  // Buscar metas do mês com usuário vinculado
  getMetas: protectedProcedure
    .input(z.object({ mes: z.number().optional(), ano: z.number().optional() }))
    .query(async ({ input }) => {
      const db = (await getDb())!;
      const now = new Date();
      const mes = input.mes ?? (now.getMonth() + 1);
      const ano = input.ano ?? now.getFullYear();
      return db.select().from(crmMetas)
        .where(and(eq(crmMetas.mes, mes), eq(crmMetas.ano, ano)))
        .orderBy(crmMetas.vendedor);
    }),

  // Salvar meta (cria ou atualiza)
  salvarMeta: protectedProcedure
    .input(z.object({
      vendedor: z.string(),
      mes: z.number(),
      ano: z.number(),
      metaValor: z.number().optional(),
      metaQtdOs: z.number().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = (await getDb())!;
      const existing = await db.select().from(crmMetas)
        .where(and(eq(crmMetas.vendedor, input.vendedor), eq(crmMetas.mes, input.mes), eq(crmMetas.ano, input.ano)))
        .limit(1);
      if (existing.length > 0) {
        await db.update(crmMetas)
          .set({ metaValor: String(input.metaValor ?? 0), metaQtdOs: input.metaQtdOs ?? 0 })
          .where(and(eq(crmMetas.vendedor, input.vendedor), eq(crmMetas.mes, input.mes), eq(crmMetas.ano, input.ano)));
      } else {
        await db.insert(crmMetas).values({
          vendedor: input.vendedor,
          mes: input.mes,
          ano: input.ano,
          metaValor: String(input.metaValor ?? 0),
          metaQtdOs: input.metaQtdOs ?? 0,
        });
      }
      return { ok: true };
    }),

  // Vincular usuário do sistema a um vendedor
  vincularUsuarioMeta: protectedProcedure
    .input(z.object({
      vendedor: z.string(),
      mes: z.number(),
      ano: z.number(),
      usuarioId: z.string().nullable(),
      usuarioNome: z.string().nullable(),
    }))
    .mutation(async ({ input }) => {
      const db = (await getDb())!;
      const existing = await db.select().from(crmMetas)
        .where(and(eq(crmMetas.vendedor, input.vendedor), eq(crmMetas.mes, input.mes), eq(crmMetas.ano, input.ano)))
        .limit(1);
      if (existing.length > 0) {
        await db.update(crmMetas)
          .set({ usuarioVinculadoId: input.usuarioId, usuarioVinculadoNome: input.usuarioNome })
          .where(and(eq(crmMetas.vendedor, input.vendedor), eq(crmMetas.mes, input.mes), eq(crmMetas.ano, input.ano)));
      } else {
        await db.insert(crmMetas).values({
          vendedor: input.vendedor,
          mes: input.mes,
          ano: input.ano,
          metaValor: "0",
          metaQtdOs: 0,
          usuarioVinculadoId: input.usuarioId,
          usuarioVinculadoNome: input.usuarioNome,
        });
      }
      return { ok: true };
    }),

  // Excluir vendedor das metas (remove todos os registros de metas do vendedor)
  excluirVendedorMeta: protectedProcedure
    .input(z.object({ vendedor: z.string(), mes: z.number(), ano: z.number() }))
    .mutation(async ({ input }) => {
      const db = (await getDb())!;
      await db.delete(crmMetas)
        .where(and(eq(crmMetas.vendedor, input.vendedor), eq(crmMetas.mes, input.mes), eq(crmMetas.ano, input.ano)));
      return { ok: true };
    }),

  // ─── Scripts de vendas por faixa ─────────────────────────────────────────────
  // Faixa 0 = "Pós-orçamento" (enviado logo após o orçamento, antes do início
  // do ciclo de follow-up das faixas 1/2/3). Demais faixas ver FAIXA_DEFAULTS
  // (1/2/3), FAIXA_LABELS_FIXOS em ScriptsFaixaPopover.tsx (11/12/13) e o
  // filtro "Objeções Preço" em CRM.tsx (20).
  listScripts: protectedProcedure
    .input(z.object({ faixa: z.number().min(0).max(20) }))
    .query(async ({ input }) => {
      const db = (await getDb())!;
      return db.select().from(crmScripts)
        .where(and(eq(crmScripts.faixa, input.faixa), eq(crmScripts.ativo, true)))
        .orderBy(crmScripts.ordem);
    }),

  updateScript: protectedProcedure
    .input(z.object({
      id: z.number(),
      titulo: z.string().max(128).optional(),
      conteudo: z.string().min(1),
      conteudo_voz: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = (await getDb())!;
      await db.update(crmScripts)
        .set({ titulo: input.titulo, conteudo: input.conteudo, conteudo_voz: input.conteudo_voz ?? null })
        .where(and(eq(crmScripts.id, input.id), lte(crmScripts.faixa, 20)));
      return { ok: true };
    }),

  addScript: protectedProcedure
    .input(z.object({
      faixa: z.number().min(0).max(20),
      titulo: z.string().max(128).optional(),
      conteudo: z.string().min(1),
      conteudo_voz: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = (await getDb())!;
      // Pega a maior ordem atual para essa faixa
      const existing = await db.select({ ordem: crmScripts.ordem })
        .from(crmScripts)
        .where(eq(crmScripts.faixa, input.faixa))
        .orderBy(desc(crmScripts.ordem))
        .limit(1);
      const nextOrdem = (existing[0]?.ordem ?? 0) + 1;
      const [inserted] = await db.insert(crmScripts).values({
        faixa: input.faixa,
        ordem: nextOrdem,
        titulo: input.titulo,
        conteudo: input.conteudo,
        conteudo_voz: input.conteudo_voz ?? null,
      }).returning({ id: crmScripts.id });
      return { ok: true, id: inserted.id };
    }),

  deleteScript: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db = (await getDb())!;
      await db.update(crmScripts)
        .set({ ativo: false })
        .where(and(eq(crmScripts.id, input.id), lte(crmScripts.faixa, 20)));
      return { ok: true };
    }),

  incrementCopiaCount: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db = (await getDb())!;
      await db.execute(sql`UPDATE crm_scripts SET copia_count = copia_count + 1 WHERE id = ${input.id} AND faixa <= 20`);
      return { ok: true };
    }),

  reorderScripts: protectedProcedure
    .input(z.object({
      faixa: z.number().min(0).max(20),
      orderedIds: z.array(z.number()),
    }))
    .mutation(async ({ input }) => {
      const db = (await getDb())!;
      await Promise.all(
        input.orderedIds.map((id, index) =>
          db.update(crmScripts)
            .set({ ordem: index })
            .where(and(eq(crmScripts.id, id), eq(crmScripts.faixa, input.faixa)))
        )
      );
      return { ok: true };
    }),

  // ─── Faixas de follow-up (dias úteis + etiqueta) ─────────────────────────────
  // Fonte única de verdade para os cortes de dias das 3 faixas de follow-up,
  // consumida por CRM.tsx (colunas/filtro/agenda), ScriptsFaixaPopover.tsx,
  // CRMConfig.tsx e InteligenteClientes.tsx (SecaoTempoFollowUp). Defaults
  // calibrados em setembro/2026 pela distribuição real de dias úteis até o
  // fechamento (calcularTempoOrcamentoPedido): cum. 0-2du≈67%, 0-5du≈79%,
  // 0-10du≈89% dos orçamentos ganhos observados.
  getFaixaEtiquetas: protectedProcedure
    .query(async () => {
      const db = (await getDb())!;
      const rows = await db.select().from(crmFaixaEtiquetas).orderBy(crmFaixaEtiquetas.faixa);
      const result: Record<1 | 2 | 3, FaixaConfig> = { ...FAIXA_DEFAULTS };
      for (const row of rows) {
        if (row.faixa === 1 || row.faixa === 2 || row.faixa === 3) {
          result[row.faixa] = { faixa: row.faixa, label: row.label, diasInicio: row.diasInicio, diasFim: row.diasFim };
        }
      }
      return result;
    }),

  saveFaixas: protectedProcedure
    .input(z.object({
      faixas: z.array(z.object({
        faixa: z.number().int().min(1).max(3),
        label: z.string().min(1).max(128),
        diasInicio: z.number().int().min(1),
        diasFim: z.number().int().min(1),
      })).length(3),
    }))
    .mutation(async ({ input }) => {
      const ordenadas = [...input.faixas].sort((a, b) => a.faixa - b.faixa);
      const faixasVistas = new Set(ordenadas.map(f => f.faixa));
      if (faixasVistas.size !== 3 || ![1, 2, 3].every(f => faixasVistas.has(f))) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "É necessário enviar exatamente as faixas 1, 2 e 3." });
      }
      for (const f of ordenadas) {
        if (f.diasFim < f.diasInicio) {
          throw new TRPCError({ code: "BAD_REQUEST", message: `Faixa ${f.faixa}: o dia final não pode ser menor que o dia inicial.` });
        }
      }
      for (let i = 1; i < ordenadas.length; i++) {
        if (ordenadas[i].diasInicio <= ordenadas[i - 1].diasFim) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: `Faixa ${ordenadas[i].faixa} (dia ${ordenadas[i].diasInicio}) não pode começar antes ou no mesmo dia em que termina a Faixa ${ordenadas[i - 1].faixa} (dia ${ordenadas[i - 1].diasFim}).`,
          });
        }
      }
      const db = (await getDb())!;
      for (const f of ordenadas) {
        const existing = await db.select().from(crmFaixaEtiquetas).where(eq(crmFaixaEtiquetas.faixa, f.faixa));
        if (existing.length > 0) {
          await db.update(crmFaixaEtiquetas)
            .set({ label: f.label, diasInicio: f.diasInicio, diasFim: f.diasFim })
            .where(eq(crmFaixaEtiquetas.faixa, f.faixa));
        } else {
          await db.insert(crmFaixaEtiquetas).values({ faixa: f.faixa, label: f.label, diasInicio: f.diasInicio, diasFim: f.diasFim });
        }
      }
      return { ok: true };
    }),

  // ─── Monitoramento de uso do CRM (tela manual) ──────────────────────────────
  // Mesmo serviço usado pelos crons de e-mail diário/semanal (ver
  // server/services/relatorioComercialCrm.ts e server/sync/scheduled-relatorio-crm-*).
  getRelatorioMonitoramento: protectedProcedure
    .input(z.object({
      dataInicio: z.string(), // "YYYY-MM-DD"
      dataFim: z.string(),    // "YYYY-MM-DD"
      tipo: z.enum(["dia", "semana"]),
    }))
    .query(async ({ input }) => {
      const { gerarRelatorioComercialCrm } = await import("../services/relatorioComercialCrm");
      return gerarRelatorioComercialCrm(input.dataInicio, input.dataFim, input.tipo);
    }),

  // ─── Sugestão de Contato (reengajamento mensal da carteira) ─────────────────
  // Reusa a fila de Inteligência de Clientes (inteligencia_acoes_clientes) já
  // existente — "atraso_recompra" (cliente recorrente que passou muito do seu
  // próprio intervalo de compra) e "primeira_sem_segunda" (comprou uma vez e
  // sumiu) são exatamente "clientes que pararam de comprar". A `prioridade`
  // já calculada (server/services/inteligenciaClientes.ts, calcularCandidatosAcao)
  // pondera urgência do atraso + relevância econômica — é o "score interno"
  // usado aqui pra ordenar quem o vendedor deve chamar primeiro. Ver também
  // [[logica-cliente-novo-reativado]].
  //
  // Cadência mensal: sincronizarFilaAcoesClientes tem cooldown de
  // DIAS_COOLDOWN_ACAO_RESOLVIDA (30 dias) antes de reabrir uma ação marcada
  // como contatada — na prática, um cliente já contatado não volta a aparecer
  // na lista por ~1 mês, mesmo continuando "parado".
  //
  // Importante: NÃO chama sincronizarFilaAcoesClientes aqui — medido em
  // 14/09/2026 contra o banco de produção, ela demora ~2 minutos (um
  // round-trip por cliente candidato, centenas deles). Rodar isso a cada
  // abertura da aba deixaria o CRM inutilizável. A fila é mantida atualizada
  // pelo cron diário do relatório (server/services/relatorioComercialCrm.ts)
  // e por quem acessa a Inteligência de Clientes — aqui só lemos o que já
  // está sincronizado.
  getSugestoesContato: protectedProcedure
    .input(z.object({ vendedor: z.string().optional() }))
    .query(async ({ input }) => {
      const db = (await getDb())!;

      const tiposReengajamento: Array<"atraso_recompra" | "primeira_sem_segunda"> = ["atraso_recompra", "primeira_sem_segunda"];
      const filtrosPendentes = [
        inArray(inteligenciaAcoesClientes.tipo, tiposReengajamento),
        eq(inteligenciaAcoesClientes.status, "pendente"),
      ];
      if (input.vendedor) filtrosPendentes.push(eq(inteligenciaAcoesClientes.vendedor, input.vendedor));
      const pendentesRows = await db.select().from(inteligenciaAcoesClientes)
        .where(and(...filtrosPendentes))
        .orderBy(desc(inteligenciaAcoesClientes.prioridade));

      const inicioMes = new Date(); inicioMes.setDate(1); inicioMes.setHours(0, 0, 0, 0);
      const filtrosContatadas = [
        inArray(inteligenciaAcoesClientes.tipo, tiposReengajamento),
        eq(inteligenciaAcoesClientes.status, "concluida"),
        gte(inteligenciaAcoesClientes.resolvidoEm, inicioMes),
      ];
      if (input.vendedor) filtrosContatadas.push(eq(inteligenciaAcoesClientes.vendedor, input.vendedor));
      const contatadasEsteMes = await db.select().from(inteligenciaAcoesClientes)
        .where(and(...filtrosContatadas));

      // Uma correção explícita para cliente recorrente prevalece sobre os sinais
      // automáticos da fila até que o usuário remova essa marcação no CRM.
      const overridesRecorrentes = await db.select({ empresa: clienteOverrides.empresa, empresaOriginal: clienteOverrides.empresaOriginal })
        .from(clienteOverrides)
        .where(eq(clienteOverrides.status, "recorrente"));
      const empresasRecorrentes = new Set(overridesRecorrentes.map(ov => normalizeEmpresaKey(ov.empresa || ov.empresaOriginal || "")));
      const sugestoesPendentes = pendentesRows.filter(a => !empresasRecorrentes.has(normalizeEmpresaKey(a.empresa ?? "")));
      const sugestoesContatadas = contatadasEsteMes.filter(a => !empresasRecorrentes.has(normalizeEmpresaKey(a.empresa ?? "")));

      return {
        sugestoes: sugestoesPendentes.map(a => ({
          id: a.id,
          tipo: a.tipo,
          empresa: a.empresa,
          vendedor: a.vendedor,
          motivo: a.motivo,
          score: a.prioridade,
          evidencia: JSON.parse(a.evidenciaJson) as Record<string, unknown>,
        })),
        contatadasEsteMes: sugestoesContatadas.length,
      };
    }),

  /** Registra com um clique que o vendedor contatou o cliente sugerido — data
   * gravada automaticamente (resolvidoEm). Mesma mutation de fundo que a fila
   * de Inteligência de Clientes usa (atualizarAcaoCliente), só que fixando
   * status/resultado em vez de expor o formulário completo. */
  registrarContatoSugestao: protectedProcedure
    .input(z.object({ id: z.number(), vendedor: z.string() }))
    .mutation(async ({ input }) => {
      const db = (await getDb())!;
      await db.update(inteligenciaAcoesClientes).set({
        status: "concluida",
        resultado: "contato_realizado",
        responsavel: input.vendedor,
        resolvidoEm: new Date(),
        updatedAt: new Date(),
      }).where(eq(inteligenciaAcoesClientes.id, input.id));
      return { ok: true };
    }),

  // ─── AUDITORIA DO CRM ────────────────────────────────────────────────────────

  /**
   * Retorna o painel de auditoria completo para um período (data inicial e final).
   * Inclui os 7 blocos: rotina, volume por faixa, descartes, limbo, velocidade suspeita,
   * ranking e diagnóstico.
   */
  getAuditoria: protectedProcedure
    .input(z.object({
      dataInicio: z.string(), // ISO date "YYYY-MM-DD"
      dataFim: z.string(),    // ISO date "YYYY-MM-DD"
      vendedor: z.string().optional(), // undefined = todos
    }))
    .query(async ({ input }) => {
      const db = (await getDb())!;

      // Converter para UTC considerando Brasília (UTC-3): 00:00 Brasília = 03:00 UTC.
      // NUNCA usar a string "T26:59:59.999Z" pra representar 23:59 Brasília — V8 trata
      // hora > 23 num literal ISO com "Z" como Invalid Date (bug real encontrado e
      // corrigido em 14/09/2026, quebrava esta query com "invalid input syntax for
      // type timestamp"). Em vez disso, soma 24h-1ms ao início do dia seguinte.
      const inicio = new Date(input.dataInicio + "T03:00:00.000Z");
      const fim = new Date(new Date(input.dataFim + "T03:00:00.000Z").getTime() + 24 * 60 * 60 * 1000 - 1);

      // Buscar todos os logs no período (com filtro opcional de vendedor)
      const logsWhere = input.vendedor
        ? and(
            sql`${crmAtividadeLog.realizadaEm} >= ${inicio}`,
            sql`${crmAtividadeLog.realizadaEm} <= ${fim}`,
            eq(crmAtividadeLog.vendedor, input.vendedor),
          )
        : and(
            sql`${crmAtividadeLog.realizadaEm} >= ${inicio}`,
            sql`${crmAtividadeLog.realizadaEm} <= ${fim}`,
          );
      const logs = await db.select().from(crmAtividadeLog)
        .where(logsWhere)
        .orderBy(crmAtividadeLog.realizadaEm);

      // Buscar todos os orçamentos do CRM para calcular limbo
      const contatos = await db.select().from(crmContatos)
        .where(sql`${crmContatos.canal} NOT IN ('perdida', 'garantiu_fechamento')`);

      // ── BLOCO A: Cumprimento de rotina manhã/tarde por dia por vendedor ──────
      // Gerar lista de dias no período
      const dias: string[] = [];
      const d = new Date(inicio);
      while (d <= fim) {
        const yyyy = d.getUTCFullYear();
        const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
        const dd = String(d.getUTCDate()).padStart(2, "0");
        dias.push(`${yyyy}-${mm}-${dd}`);
        d.setUTCDate(d.getUTCDate() + 1);
      }

      // Agrupar logs por vendedor + dia + turno
      const rotinaPorVendedorDiaTurno: Record<string, Record<string, { manha: boolean; tarde: boolean; acoes: number }>> = {};
      for (const log of logs) {
        const dt = new Date(log.realizadaEm);
        // Ajusta para Brasília (UTC-3)
        const hBrasilia = ((dt.getUTCHours() - 3) + 24) % 24;
        const dtBrasilia = new Date(dt.getTime() - 3 * 60 * 60 * 1000);
        const diaStr = `${dtBrasilia.getUTCFullYear()}-${String(dtBrasilia.getUTCMonth() + 1).padStart(2, "0")}-${String(dtBrasilia.getUTCDate()).padStart(2, "0")}`;
        const turno = hBrasilia >= 6 && hBrasilia < 12 ? "manha" : hBrasilia >= 12 && hBrasilia < 18 ? "tarde" : "noite";
        const v = log.vendedor;
        if (!rotinaPorVendedorDiaTurno[v]) rotinaPorVendedorDiaTurno[v] = {};
        if (!rotinaPorVendedorDiaTurno[v][diaStr]) rotinaPorVendedorDiaTurno[v][diaStr] = { manha: false, tarde: false, acoes: 0 };
        if (turno === "manha") rotinaPorVendedorDiaTurno[v][diaStr].manha = true;
        if (turno === "tarde") rotinaPorVendedorDiaTurno[v][diaStr].tarde = true;
        rotinaPorVendedorDiaTurno[v][diaStr].acoes++;
      }

      // Calcular aderência por vendedor
      const vendedores = Array.from(new Set(logs.map(l => l.vendedor))).sort();
      const blocoA = vendedores.map(v => {
        let manhasOk = 0, tardesOk = 0;
        const diasDetalhes: Record<string, { manha: boolean; tarde: boolean; acoes: number }> = {};
        for (const dia of dias) {
          const r = rotinaPorVendedorDiaTurno[v]?.[dia] ?? { manha: false, tarde: false, acoes: 0 };
          diasDetalhes[dia] = r;
          if (r.manha) manhasOk++;
          if (r.tarde) tardesOk++;
        }
        const totalDias = dias.length;
        const aderencia = totalDias > 0 ? Math.round(((manhasOk + tardesOk) / (totalDias * 2)) * 100) : 0;
        return { vendedor: v, manhasOk, tardesOk, totalDias, aderencia, dias: diasDetalhes };
      });

      // ── BLOCO B: Volume por faixa ─────────────────────────────────────────────
      // Faixa é determinada pela ação registrarContato e o detalhe "faixa=X"
      // Como não temos a faixa no log diretamente, usamos a tabela crm_contatos
      // e calculamos a faixa com base nos dias desde a criação do orçamento
      const contatosNoPeriodo = await db.select().from(crmContatos)
        .where(and(
          sql`${crmContatos.contatadoEm} >= ${inicio}`,
          sql`${crmContatos.contatadoEm} <= ${fim}`,
          sql`${crmContatos.canal} NOT IN ('perdida', 'garantiu_fechamento')`,
        ));

      // Para calcular a faixa, precisamos do orçamento original
      // Faixa 1: 0-3 dias, Faixa 2: 4-15 dias, Faixa 3: 16-30 dias
      // Como não temos a data de criação do orçamento aqui, usamos o número do contato como proxy
      // numeroContato=1 ≈ Faixa 1, numeroContato=2 ≈ Faixa 2+
      // Melhor: usar o log com detalhe para extrair a faixa
      const blocoB = vendedores.map(v => {
        const logsFaixa = logs.filter(l => l.vendedor === v && l.acao === "registrarContato");
        // Extrair faixa do detalhe: "canal=xxx contato#N"
        let faixa1 = 0, faixa2 = 0, faixa3 = 0;
        for (const l of logsFaixa) {
          const match = (l.detalhe ?? "").match(/contato#(\d+)/);
          const numContato = match ? parseInt(match[1]) : 1;
          if (numContato === 1) faixa1++;
          else if (numContato === 2) faixa2++;
          else faixa3++;
        }
        return { vendedor: v, faixa1, faixa2, faixa3, total: faixa1 + faixa2 + faixa3 };
      });

      // ── BLOCO C: Descartes ────────────────────────────────────────────────────
      const blocoC = vendedores.map(v => {
        const descartes = logs.filter(l => l.vendedor === v && l.acao === "descartar").length;
        return { vendedor: v, descartes };
      });

      // ── BLOCO D: Propostas no limbo ───────────────────────────────────────────
      // Propostas com 0 contatos registrados há mais de 3 dias
      // Busca orçamentos do CRM que não têm contato há mais de 3 dias
      const agora = new Date();
      const orcamentosComContato = new Map<string, { ultimoContato: Date; vendedor: string; empresa: string }>();
      for (const c of contatos) {
        const prev = orcamentosComContato.get(c.orcamentoId);
        const dt = new Date(c.contatadoEm);
        if (!prev || dt > prev.ultimoContato) {
          orcamentosComContato.set(c.orcamentoId, { ultimoContato: dt, vendedor: c.vendedor, empresa: c.empresa });
        }
      }
      // Buscar orçamentos sem nenhum contato (nunca foram contatados)
      const orcamentosComContatoIds = new Set(contatos.map(c => c.orcamentoId));
      // Buscar todos os orçamentos do CRM (incluindo os sem contato)
      const todosOrcamentos = await db.select().from(crmContatos)
        .where(sql`${crmContatos.canal} = 'perdida' OR ${crmContatos.canal} = 'garantiu_fechamento'`)
        .limit(0); // apenas para ter o tipo
      void todosOrcamentos;

      const limbo: Array<{ orcamentoId: string; empresa: string; vendedor: string; diasSemContato: number; risco: string }> = [];
      for (const [orcId, info] of orcamentosComContato.entries()) {
        const diasSemContato = Math.floor((agora.getTime() - info.ultimoContato.getTime()) / (1000 * 60 * 60 * 24));
        if (diasSemContato > 3) {
          let risco = "baixo";
          if (diasSemContato >= 16) risco = "critico";
          else if (diasSemContato >= 7) risco = "alto";
          else if (diasSemContato >= 4) risco = "medio";
          limbo.push({ orcamentoId: orcId, empresa: info.empresa, vendedor: info.vendedor, diasSemContato, risco });
        }
      }
      limbo.sort((a, b) => b.diasSemContato - a.diasSemContato);

      // ── BLOCO E: Velocidade suspeita ──────────────────────────────────────────
      // Detecta vendedores que registraram >= 15 ações em < 10 minutos
      const JANELA_MS = 10 * 60 * 1000; // 10 minutos
      const LIMITE_ACOES = 15;
      const alertasVelocidade: Array<{ vendedor: string; dataHora: string; qtdAcoes: number; intervaloMedioSeg: number }> = [];
      for (const v of vendedores) {
        const logsV = logs
          .filter(l => l.vendedor === v)
          .sort((a, b) => new Date(a.realizadaEm).getTime() - new Date(b.realizadaEm).getTime());
        // Janela deslizante
        for (let i = 0; i < logsV.length; i++) {
          const tInicio = new Date(logsV[i].realizadaEm).getTime();
          let count = 1;
          let j = i + 1;
          while (j < logsV.length && new Date(logsV[j].realizadaEm).getTime() - tInicio <= JANELA_MS) {
            count++;
            j++;
          }
          if (count >= LIMITE_ACOES) {
            const intervaloMedioSeg = count > 1
              ? Math.round((new Date(logsV[j - 1].realizadaEm).getTime() - tInicio) / ((count - 1) * 1000))
              : 0;
            alertasVelocidade.push({
              vendedor: v,
              dataHora: logsV[i].realizadaEm.toISOString(),
              qtdAcoes: count,
              intervaloMedioSeg,
            });
            i = j - 1; // avança para não duplicar alertas
          }
        }
      }

      // ── BLOCO F: Ranking de engajamento ───────────────────────────────────────
      const blocoF = vendedores.map(v => {
        const totalContatos = logs.filter(l => l.vendedor === v && l.acao === "registrarContato").length;
        const totalDescartes = logs.filter(l => l.vendedor === v && l.acao === "descartar").length;
        const aderencia = blocoA.find(b => b.vendedor === v)?.aderencia ?? 0;
        const score = totalContatos * 2 + totalDescartes + aderencia;
        return { vendedor: v, totalContatos, totalDescartes, aderencia, score };
      }).sort((a, b) => b.score - a.score);

      // ── BLOCO G: Diagnóstico executivo ───────────────────────────────────────
      // Identifica o principal gargalo
      const menorAderencia = [...blocoA].sort((a, b) => a.aderencia - b.aderencia)[0];
      const maiorLimbo = limbo.length;
      const temAlertaVelocidade = alertasVelocidade.length > 0;
      let diagnostico = "";
      if (temAlertaVelocidade) {
        diagnostico = `⚠️ Alerta crítico: ${alertasVelocidade[0].vendedor} registrou ${alertasVelocidade[0].qtdAcoes} ações em menos de 10 minutos — possível preenchimento aleatório. Recomenda-se conversa imediata.`;
      } else if (menorAderencia && menorAderencia.aderencia < 60) {
        diagnostico = `🚨 ${menorAderencia.vendedor} está com ${menorAderencia.aderencia}% de aderência à rotina de CRM (meta: 80%). Verificar se há sobrecarga operacional ou resistência ao método.`;
      } else if (maiorLimbo > 5) {
        diagnostico = `💤 Há ${maiorLimbo} propostas paradas no limbo sem contato há mais de 3 dias. O principal gargalo é o follow-up de Faixa 2 e 3.`;
      } else {
        diagnostico = `✅ Rotina de CRM está sendo cumprida pelo time. Nenhum alerta crítico identificado no período.`;
      }

      // ── BLOCO H: Exclusões de contato com detalhe de faixas ─────────────────
      // Busca logs de ação 'desfazer_contato' no período
      const logsExclusao = logs.filter(l => l.acao === "desfazer_contato");
      // Para cada exclusão, verificar quantas faixas o orçamento tinha preenchidas
      // Buscar todos os contatos dos orçamentos excluídos
      const orcIdsExcluidos = Array.from(new Set(logsExclusao.map(l => l.orcamentoId).filter(Boolean))) as string[];
      const contatosExcluidos = orcIdsExcluidos.length > 0
        ? await db.select().from(crmContatos)
            .where(sql`${crmContatos.orcamentoId} IN (${sql.join(orcIdsExcluidos.map(id => sql`${id}`), sql`, `)})`)
        : [];
      // Mapear contatos por orcamentoId
      const contatosPorOrcExcluido: Record<string, typeof contatosExcluidos> = {};
      for (const c of contatosExcluidos) {
        if (!contatosPorOrcExcluido[c.orcamentoId]) contatosPorOrcExcluido[c.orcamentoId] = [];
        contatosPorOrcExcluido[c.orcamentoId].push(c);
      }
      // Montar lista de exclusões com detalhe de faixas
      const blocoH = logsExclusao.map(l => {
        const orcId = l.orcamentoId ?? "";
        const contatosDoOrc = contatosPorOrcExcluido[orcId] ?? [];
        // Calcular quais faixas tinham contato (faixa = numeroContato: 1=F1, 2=F2, 3=F3)
        const numContatos = contatosDoOrc.filter(c => !['perdida','garantiu_fechamento'].includes(c.canal)).length;
        const temFaixa1 = contatosDoOrc.some(c => c.numeroContato === 1 && !['perdida','garantiu_fechamento'].includes(c.canal));
        const temFaixa2 = contatosDoOrc.some(c => c.numeroContato === 2 && !['perdida','garantiu_fechamento'].includes(c.canal));
        const temFaixa3 = contatosDoOrc.some(c => c.numeroContato >= 3 && !['perdida','garantiu_fechamento'].includes(c.canal));
        const faixasCompletas = [temFaixa1, temFaixa2, temFaixa3].filter(Boolean).length;
        return {
          orcamentoId: orcId,
          empresa: l.empresa ?? "",
          vendedor: l.vendedor,
          dataExclusao: l.realizadaEm.toISOString(),
          detalhe: l.detalhe ?? "",
          numContatosAntes: numContatos + 1, // +1 porque o excluído já foi removido
          temFaixa1,
          temFaixa2,
          temFaixa3,
          faixasCompletas,
          todasFaixas: temFaixa1 && temFaixa2 && temFaixa3,
        };
      }).sort((a, b) => new Date(b.dataExclusao).getTime() - new Date(a.dataExclusao).getTime());

      // Totais de exclusões
      const totalExclusoes = blocoH.length;
      const exclusoesComTodasFaixas = blocoH.filter(e => e.todasFaixas).length;
      const exclusoesSemNenhumaFaixa = blocoH.filter(e => !e.temFaixa1 && !e.temFaixa2 && !e.temFaixa3).length;

      return {
        periodo: { inicio: input.dataInicio, fim: input.dataFim },
        vendedorFiltro: input.vendedor ?? null,
        dias,
        vendedores,
        blocoA,
        blocoB,
        blocoC,
        blocoD: limbo.slice(0, 20), // top 20 propostas no limbo
        blocoE: alertasVelocidade,
        blocoF,
        blocoG: diagnostico,
        blocoH,
        resumoExclusoes: { total: totalExclusoes, comTodasFaixas: exclusoesComTodasFaixas, semNenhumaFaixa: exclusoesSemNenhumaFaixa },
      };
    }),

  /**
   * Retorna o log bruto de atividade de um vendedor em um dia específico.
   * Usado para drill-down no calendário.
   */
  getLogDia: protectedProcedure
    .input(z.object({
      vendedor: z.string(),
      data: z.string(), // "YYYY-MM-DD"
    }))
    .query(async ({ input }) => {
      const db = (await getDb())!;
      const inicio = new Date(input.data + "T03:00:00.000Z"); // 00:00 Brasília = 03:00 UTC
      // Ver comentário em getAuditoria acima sobre por que não usar "T26:59:59.999Z" direto.
      const fim = new Date(new Date(input.data + "T03:00:00.000Z").getTime() + 24 * 60 * 60 * 1000 - 1);
      const logs = await db.select().from(crmAtividadeLog)
        .where(and(
          eq(crmAtividadeLog.vendedor, input.vendedor),
          sql`${crmAtividadeLog.realizadaEm} >= ${inicio}`,
          sql`${crmAtividadeLog.realizadaEm} <= ${fim}`,
        ))
        .orderBy(crmAtividadeLog.realizadaEm);
      return logs.map(l => ({
        ...l,
        realizadaEm: l.realizadaEm.toISOString(),
        horaBrasilia: (() => {
          const dt = new Date(l.realizadaEm);
          const hBr = ((dt.getUTCHours() - 3) + 24) % 24;
          const mBr = dt.getUTCMinutes();
          return `${String(hBr).padStart(2, "0")}:${String(mBr).padStart(2, "0")}`;
        })(),
      }));
    }),
});
