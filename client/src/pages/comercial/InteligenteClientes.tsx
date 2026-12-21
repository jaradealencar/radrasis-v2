import { useState, useMemo, useEffect } from "react";
import { trpc } from "@/lib/trpc";
import {
  Users, UserPlus, TrendingDown, TrendingUp, ShoppingCart,
  AlertTriangle, Percent, CalendarDays, DollarSign, Repeat, Trophy, Info,
  CheckCircle2, XCircle, Clock3, ChevronRight, HelpCircle, Filter, Layers,
  Download, Sparkles, Send, UserCheck, SlidersHorizontal, MessageSquareText,
  Printer, Calculator,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import {
  Table, TableHeader, TableBody, TableFooter,
  TableRow, TableHead, TableCell,
} from "@/components/ui/table";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import {
  Tooltip, TooltipContent, TooltipProvider, TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip as ChartTooltip, ResponsiveContainer, Cell, ReferenceArea,
  PieChart, Pie, Legend,
} from "recharts";
import KpiCard from "@/components/KpiCard";
import { fmtBrl, fmtNum, fmtPct, fmtDate, fmtPeriodoMeses } from "@/lib/format";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle, EmptyDescription } from "@/components/ui/empty";
import { FaixaDiasConfigForm } from "@/components/FaixaDiasConfigForm";
import MarketingFinanceiro from "@/pages/financeiro/MarketingFinanceiro";
import VistaRetencao from "@/pages/comercial/VistaRetencao";
import PainelMeta from "@/pages/comercial/PainelMeta";
import PriceRevenueDashboard from "@/components/PriceRevenueDashboard";
import EvolucaoFaixaTicket from "@/pages/comercial/EvolucaoFaixaTicket";

// ─── Helpers ─────────────────────────────────────────────────────────────────

const MESES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

function pad(n: number) { return String(n).padStart(2, "0"); }

export const CLASSIFICACAO_INFO: Record<string, { label: string; cor: string; icone: string; corHex: string; descricao: string }> = {
  primeira_compra: {
    label: "Primeira compra", cor: "bg-blue-50 text-blue-700 border-blue-200", icone: "🆕", corHex: "#3b82f6",
    descricao: "Cliente com apenas 1 compra válida em todo o histórico local. Ainda não há uma segunda compra para saber se ele vai voltar.",
  },
  recompra_observada: {
    label: "Recompra observada", cor: "bg-slate-100 text-slate-700 border-slate-200", icone: "🔁", corHex: "#64748b",
    descricao: "Cliente com 2 ou mais compras, sem sinal de atraso relevante nem variação forte de volume — está comprando dentro do padrão de sempre dele.",
  },
  em_crescimento: {
    label: "Em crescimento", cor: "bg-green-50 text-green-700 border-green-200", icone: "📈", corHex: "#22c55e",
    descricao: "O valor comprado na janela atual está 20% ou mais acima da janela anterior de mesmo tamanho — sinal de aumento de consumo.",
  },
  reducao_volume: {
    label: "Redução de volume", cor: "bg-red-50 text-red-700 border-red-200", icone: "📉", corHex: "#ef4444",
    descricao: "O valor comprado na janela atual caiu 20% ou mais em relação à janela anterior de mesmo tamanho — sinal de queda de consumo.",
  },
  intervalo_acima_habitual: {
    label: "Atraso na recompra", cor: "bg-amber-50 text-amber-700 border-amber-200", icone: "⏰", corHex: "#f59e0b",
    descricao: "Já se passou 1,5x ou mais o intervalo mediano de compra desse cliente sem uma nova compra registrada — pode ser atraso, não é necessariamente perda do cliente.",
  },
  historico_insuficiente: {
    label: "Histórico insuficiente", cor: "bg-slate-50 text-slate-500 border-slate-200", icone: "❔", corHex: "#94a3b8",
    descricao: "Menos de 3 compras válidas em todo o histórico — amostra pequena demais para calcular mediana de intervalo ou tendência com confiança.",
  },
};

/** Ordem fixa de exibição no dashboard e na legenda — do sinal mais positivo
 * ao mais crítico, com "sem dado suficiente" por último. */
const ORDEM_CLASSIFICACOES = [
  "em_crescimento", "recompra_observada", "primeira_compra",
  "intervalo_acima_habitual", "reducao_volume", "historico_insuficiente",
] as const;

// Score de Probabilidade de Compra (Fase 1) — mesma fórmula/cores do CRM de
// Propostas (client/src/pages/comercial/CRM.tsx), sem ajuste por proposta
// específica (aqui é o perfil do cliente, não uma proposta em aberto).
function ProbabilidadeBadge({ p, explicacao }: { p: number | null | undefined; explicacao?: string[] }) {
  if (p == null) return <span className="text-slate-300">—</span>;
  const cor = p >= 50 ? "text-green-700 bg-green-100 border-green-200"
    : p >= 25 ? "text-amber-700 bg-amber-100 border-amber-200"
    : "text-red-700 bg-red-100 border-red-200";
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-[10px] font-bold cursor-default ${cor}`}>
            <TrendingUp className="w-2.5 h-2.5" /> {p}%
          </span>
        </TooltipTrigger>
        {explicacao && explicacao.length > 0 && (
          <TooltipContent side="top" className="text-xs max-w-[260px]">
            <div className="space-y-0.5">
              {explicacao.map((linha, i) => <p key={i}>{linha}</p>)}
            </div>
          </TooltipContent>
        )}
      </Tooltip>
    </TooltipProvider>
  );
}

const TIPO_ACAO_INFO: Record<string, { label: string; cor: string }> = {
  primeira_sem_segunda: { label: "1ª compra sem repetição", cor: "bg-blue-50 text-blue-700 border-blue-200" },
  atraso_recompra: { label: "Atraso na recompra", cor: "bg-amber-50 text-amber-700 border-amber-200" },
  alto_volume_baixa_margem: { label: "Alto volume, margem baixa", cor: "bg-purple-50 text-purple-700 border-purple-200" },
};

const RESULTADO_OPCOES: Array<{ value: string; label: string }> = [
  { value: "contato_realizado", label: "Contato realizado" },
  { value: "sem_resposta", label: "Sem resposta" },
  { value: "projeto_futuro", label: "Projeto futuro" },
  { value: "orcamento_solicitado", label: "Orçamento solicitado" },
  { value: "compra", label: "Compra" },
  { value: "adiamento", label: "Adiamento" },
  { value: "sem_interesse", label: "Sem interesse" },
];

function Badge({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${className}`}>
      {children}
    </span>
  );
}

// ─── Seletor de Período (mês/ano, convertido para datas no consumo) ──────────

function SeletorPeriodo({
  dataInicial, dataFinal, onChange,
}: {
  dataInicial: string; dataFinal: string;
  onChange: (ini: string, fim: string) => void;
}) {
  const anos = useMemo(() => {
    const a = new Date().getFullYear();
    return [a, a - 1, a - 2, a - 3];
  }, []);

  const [anoIni, mesIni] = dataInicial.split("-").map(Number);
  const [anoFim, mesFim] = dataFinal.split("-").map(Number);

  function alterarInicio(inicio: string) {
    const fimAtual = `${anoFim}-${pad(mesFim)}`;
    onChange(inicio, inicio > fimAtual ? inicio : fimAtual);
  }

  function alterarFim(fim: string) {
    const inicioAtual = `${anoIni}-${pad(mesIni)}`;
    onChange(fim < inicioAtual ? fim : inicioAtual, fim);
  }

  function setAnoCompleto(ano: number) {
    onChange(`${ano}-01`, `${ano}-12`);
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {anos.map(a => (
        <button
          key={a}
          onClick={() => setAnoCompleto(a)}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
            dataInicial === `${a}-01` && dataFinal === `${a}-12`
              ? "bg-blue-600 text-white border-blue-600"
              : "bg-white text-slate-600 border-slate-200 hover:border-blue-400 hover:text-blue-600"
          }`}
        >
          {a}
        </button>
      ))}
      <div className="w-px h-5 bg-slate-200" />
      <div className="flex items-center gap-1.5">
        <CalendarDays className="w-3.5 h-3.5 text-slate-400" />
        <select
          aria-label="Mês inicial do período de análise"
          value={mesIni}
          onChange={e => alterarInicio(`${anoIni}-${pad(Number(e.target.value))}`)}
          className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 bg-white text-slate-700 focus:outline-none focus:border-blue-400"
        >
          {MESES.map((m, i) => <option key={i + 1} value={i + 1}>{m.slice(0, 3)}</option>)}
        </select>
        <select
          aria-label="Ano inicial do período de análise"
          value={anoIni}
          onChange={e => alterarInicio(`${e.target.value}-${pad(mesIni)}`)}
          className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 bg-white text-slate-700 focus:outline-none focus:border-blue-400"
        >
          {anos.map(a => <option key={a} value={a}>{a}</option>)}
        </select>
      </div>
      <span className="text-xs text-slate-400 font-medium">até</span>
      <div className="flex items-center gap-1.5">
        <select
          aria-label="Mês final do período de análise"
          value={mesFim}
          onChange={e => alterarFim(`${anoFim}-${pad(Number(e.target.value))}`)}
          className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 bg-white text-slate-700 focus:outline-none focus:border-blue-400"
        >
          {MESES.map((m, i) => <option key={i + 1} value={i + 1}>{m.slice(0, 3)}</option>)}
        </select>
        <select
          aria-label="Ano final do período de análise"
          value={anoFim}
          onChange={e => alterarFim(`${e.target.value}-${pad(mesFim)}`)}
          className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 bg-white text-slate-700 focus:outline-none focus:border-blue-400"
        >
          {anos.map(a => <option key={a} value={a}>{a}</option>)}
        </select>
      </div>
    </div>
  );
}

// ─── Modal do dicionário de métricas ──────────────────────────────────────────

function DicionarioMetricasModal({ open, onOpenChange, metricas }: {
  open: boolean; onOpenChange: (v: boolean) => void;
  metricas: Array<{ id: string; nome: string; formula: string; periodo: string; limitacoes: string }> | undefined;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>O que significa cada métrica</DialogTitle>
          <DialogDescription>Fórmula, período de cálculo e limitações conhecidas de cada indicador desta tela.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 mt-2">
          {(metricas ?? []).map(m => (
            <div key={m.id} className="border-b border-slate-100 pb-3 last:border-0">
              <p className="text-sm font-bold text-slate-800">{m.nome}</p>
              <p className="text-xs text-slate-600 mt-1"><span className="font-semibold">Fórmula:</span> {m.formula}</p>
              <p className="text-xs text-slate-500 mt-0.5"><span className="font-semibold">Período:</span> {m.periodo}</p>
              {m.limitacoes && m.limitacoes !== "—" && (
                <p className="text-xs text-amber-600 mt-0.5"><span className="font-semibold">Limitações:</span> {m.limitacoes}</p>
              )}
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Ficha do cliente (modal) ─────────────────────────────────────────────────

function FichaClienteModal({ empresaKey, onClose }: { empresaKey: string | null; onClose: () => void }) {
  const { data, isLoading } = trpc.performanceComercial.getFichaCliente.useQuery(
    { empresaKey: empresaKey ?? "" },
    { enabled: !!empresaKey }
  );

  return (
    <Dialog open={!!empresaKey} onOpenChange={v => { if (!v) onClose(); }}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        {isLoading && <p className="text-sm text-slate-500 py-8 text-center">Carregando ficha...</p>}
        {!isLoading && data && (
          <>
            <DialogHeader>
              <DialogTitle>{data.empresaExibicao}</DialogTitle>
              {data.analise && (
                <DialogDescription>
                  <Badge className={CLASSIFICACAO_INFO[data.analise.classificacao]?.cor ?? ""}>
                    {CLASSIFICACAO_INFO[data.analise.classificacao]?.icone} {CLASSIFICACAO_INFO[data.analise.classificacao]?.label}
                  </Badge>
                  {data.analise.confiancaClassificacao === "baixa" && (
                    <span className="ml-2 text-[11px] text-amber-600">(amostra pequena — classificação de baixa confiança)</span>
                  )}
                </DialogDescription>
              )}
            </DialogHeader>
            {data.analise && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 my-3">
                <div className="bg-slate-50 rounded-lg p-3">
                  <p className="text-[10px] text-slate-400 uppercase font-bold">Compras válidas</p>
                  <p className="text-lg font-bold text-slate-800">{data.analise.totalComprasValidas}</p>
                </div>
                <div className="bg-slate-50 rounded-lg p-3">
                  <p className="text-[10px] text-slate-400 uppercase font-bold">Última compra</p>
                  <p className="text-sm font-bold text-slate-800">{fmtDate(data.analise.ultimaCompra)}</p>
                  <p className="text-[10px] text-slate-400">{data.analise.diasDesdeUltimaCompra} dias atrás</p>
                </div>
                <div className="bg-slate-50 rounded-lg p-3">
                  <p className="text-[10px] text-slate-400 uppercase font-bold">Intervalo típico</p>
                  <p className="text-sm font-bold text-slate-800">{data.analise.medianaIntervaloDias ? `${Math.round(data.analise.medianaIntervaloDias)} dias` : "—"}</p>
                  <p className="text-[10px] text-slate-400">{data.analise.qtdIntervalos} intervalo(s)</p>
                </div>
                <div className="bg-slate-50 rounded-lg p-3">
                  <p className="text-[10px] text-slate-400 uppercase font-bold">Margem histórica</p>
                  <p className="text-sm font-bold text-slate-800">{data.analise.margemHistoricaPct !== null ? fmtPct(data.analise.margemHistoricaPct) : "indisponível"}</p>
                </div>
              </div>
            )}
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">Histórico de pedidos ({data.historico.length})</p>
            <Table className="text-xs">
              <TableHeader>
                <TableRow>
                  <TableHead>Data</TableHead>
                  <TableHead>OS</TableHead>
                  <TableHead className="text-right">Valor</TableHead>
                  <TableHead className="text-right">Margem</TableHead>
                  <TableHead>Vendedor</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {[...data.historico].reverse().map((h, i) => (
                  <TableRow key={i}>
                    <TableCell>{fmtDate(h.data)}</TableCell>
                    <TableCell>{h.osNumero}</TableCell>
                    <TableCell className="text-right">{fmtBrl(h.valor)}</TableCell>
                    <TableCell className="text-right">
                      {h.contribuicao !== null && h.valor > 0 ? fmtPct((h.contribuicao / h.valor) * 100) : "—"}
                    </TableCell>
                    <TableCell>{h.vendedor}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ─── Vista: Visão Geral ────────────────────────────────────────────────────────

function VistaVisaoGeral({ dataInicial, dataFinal }: { dataInicial: string; dataFinal: string }) {
  const [showDicionario, setShowDicionario] = useState(false);
  const { data, isLoading, isError, refetch } = trpc.performanceComercial.getVisaoGeralClientes.useQuery({ dataInicial, dataFinal });
  const vg = data?.visaoGeral;

  if (isLoading) {
    return <div className="grid grid-cols-2 md:grid-cols-4 gap-4">{[...Array(8)].map((_, i) => <div key={i} className="bg-white rounded-xl border border-slate-200 h-24 animate-pulse" />)}</div>;
  }
  if (isError || !vg) {
    return (
      <div className="bg-white rounded-xl border border-red-200 shadow-sm p-10 text-center">
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon"><AlertTriangle /></EmptyMedia>
            <EmptyTitle>Não foi possível carregar a visão geral</EmptyTitle>
            <EmptyDescription>O histórico local de O.S. não respondeu. Tente carregar novamente.</EmptyDescription>
          </EmptyHeader>
          <button type="button" onClick={() => void refetch()} className="mt-4 rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
            Tentar novamente
          </button>
        </Empty>
      </div>
    );
  }
  if (vg.clientesCompradoresPeriodo === 0) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-10">
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon"><Users /></EmptyMedia>
            <EmptyTitle>Sem clientes compradores no período</EmptyTitle>
            <EmptyDescription>Nenhuma O.S. válida foi encontrada no histórico local para o intervalo {dataInicial} a {dataFinal}.</EmptyDescription>
            <EmptyDescription>Escolha outro período de análise.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
          Base de clientes — {fmtPeriodoMeses(dataInicial.slice(0, 7), dataFinal.slice(0, 7))}
        </p>
        <button onClick={() => setShowDicionario(true)} className="flex items-center gap-1 text-[11px] text-blue-600 hover:text-blue-700 font-semibold">
          <HelpCircle className="w-3.5 h-3.5" /> O que significa isso?
        </button>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KpiCard icon={Users} label="Clientes compradores" value={fmtNum(vg.clientesCompradoresPeriodo)} sub="Empresas com pedido válido no período" color="#3b82f6" />
        <KpiCard icon={UserPlus} label="Primeira compra observada" value={fmtNum(vg.primeiraCompraObservada)} sub="Sem histórico anterior no sistema" color="#22c55e" />
        <KpiCard icon={Repeat} label="Recompra no período" value={fmtNum(vg.recompraNoPeriodo)} sub="Já haviam comprado antes" color="#8b5cf6" />
        <KpiCard icon={ShoppingCart} label="Ticket médio" value={vg.ticketMedioPedido !== null ? fmtBrl(vg.ticketMedioPedido) : "—"} sub={`${fmtNum(vg.qtdPedidosValidos)} pedidos válidos`} color="#0ea5e9" />
        <KpiCard icon={Trophy} label="Concentração (top 20%)" value={vg.concentracaoTop20PctReceitaPct !== null ? fmtPct(vg.concentracaoTop20PctReceitaPct) : "—"} sub={`${vg.concentracaoTop20PctClientes} clientes concentram esse valor`} color={vg.concentracaoTop20PctReceitaPct && vg.concentracaoTop20PctReceitaPct > 60 ? "#ef4444" : "#f59e0b"} />
        <KpiCard
          icon={DollarSign} label="Margem de contribuição" value={vg.margemContribuicaoPct !== null ? fmtPct(vg.margemContribuicaoPct) : "indisponível"}
          sub={vg.margemContribuicaoCobertura === "completa" ? "Cobertura completa" : vg.margemContribuicaoCobertura === "parcial" ? "Cobertura parcial — alguns pedidos sem custo" : "Sem pedidos com custo conhecido"}
          color="#14b8a6"
        />
        <KpiCard icon={AlertTriangle} label="Intervalo acima do habitual" value={fmtNum(vg.classificacoes.intervalo_acima_habitual)} sub="Clientes com sinal de atraso na recompra" color="#f59e0b" />
        <KpiCard icon={TrendingDown} label="Redução de volume" value={fmtNum(vg.classificacoes.reducao_volume)} sub="Comprando menos que na janela anterior" color="#ef4444" />
      </div>

      <SecaoTempoFollowUp />
      <SecaoRecompraNovosReativados dataInicial={dataInicial} dataFinal={dataFinal} />

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100">
          <h3 className="text-sm font-bold text-slate-700">Top clientes por valor comprado no período</h3>
          {vg.amostraPequena && <p className="text-xs text-amber-600 mt-0.5">Amostra pequena ({vg.clientesCompradoresPeriodo} clientes) — RFM e rankings têm baixa confiabilidade estatística.</p>}
        </div>
        <Table className="text-xs">
          <TableHeader>
            <TableRow>
              <TableHead>Cliente</TableHead>
              <TableHead className="text-right">Valor</TableHead>
              <TableHead className="text-right">Pedidos</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {vg.topClientesPorValor.map((c, i) => (
              <TableRow key={i}>
                <TableCell className="font-semibold">{c.empresa}</TableCell>
                <TableCell className="text-right">{fmtBrl(c.valor)}</TableCell>
                <TableCell className="text-right">{c.qtdPedidos}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <DicionarioMetricasModal open={showDicionario} onOpenChange={setShowDicionario} metricas={data?.dicionarioMetricas} />
    </div>
  );
}

// ─── Seção: Recompra de Clientes Novos e Reativados ──────────────────────────

function SecaoRecompraNovosReativados({ dataInicial, dataFinal }: { dataInicial: string; dataFinal: string }) {
  const { data, isLoading } = trpc.performanceComercial.getRecompraNovosReativados.useQuery({ dataInicial, dataFinal });
  if (isLoading) return <div className="bg-white rounded-xl border border-slate-200 h-40 animate-pulse" />;
  if (!data) return null;

  const grupos: Array<{ chave: "novos" | "reativados"; label: string; icone: string }> = [
    { chave: "novos", label: "Clientes Novos", icone: "🆕" },
    { chave: "reativados", label: "Clientes Reativados", icone: "🔄" },
  ];

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="p-4 border-b border-slate-100">
        <h3 className="text-sm font-bold text-slate-700">Recompra — Clientes Novos e Reativados</h3>
        <p className="text-xs text-slate-400 mt-0.5">
          Novo: nunca comprou antes do período. Reativado: última compra {data.mesesInatividadeParaReativado}+ meses antes do período.
          Recompra é medida até hoje, não só dentro do período.
        </p>
      </div>
      <div className="divide-y divide-slate-100">
        {grupos.map(g => {
          const grupo = data[g.chave];
          const rotuloEntrada = g.chave === "novos" ? "que tornou o cliente NOVO (nunca tinha comprado antes)" : "que REATIVOU o cliente (6+ meses sem comprar)";
          const totalFaturamentoPosicoes = grupo.faturamentoPorPosicaoCompra.reduce((s, p) => s + p.faturamento, 0);
          const totalPedidosPosicoes = grupo.faturamentoPorPosicaoCompra.reduce((s, p) => s + p.qtdPedidos, 0);
          const labelPosicao: Record<string, string> = { "1": "1º mês (mês de entrada)", "2": "2º mês com compra", "3": "3º mês com compra", "4+": "4º mês com compra em diante" };
          return (
            <div key={g.chave} className="p-4">
              <p className="text-xs font-bold text-slate-600 mb-2">{g.icone} {g.label} ({grupo.total} clientes qualificados no período)</p>
              {grupo.total === 0 ? (
                <p className="text-xs text-slate-400">Nenhum cliente nesta categoria no período.</p>
              ) : (
                <>
                  <div className="flex items-baseline gap-2 mb-2">
                    <span className="text-2xl font-bold text-slate-800">{grupo.taxaPct !== null ? fmtPct(grupo.taxaPct) : "—"}</span>
                    <span className="text-xs text-slate-400">dos {grupo.total} clientes desta categoria voltaram a comprar depois ({grupo.comRecompra} de {grupo.total} recompraram)</span>
                  </div>
                  <div className="bg-slate-50 rounded-lg px-3 py-2 mb-3">
                    <p className="text-[10px] text-slate-400 uppercase font-bold">Faturamento no período (compra de entrada de todos os {grupo.total} clientes)</p>
                    <p className="text-lg font-bold text-slate-800">{fmtBrl(grupo.faturamentoNoPeriodo)}</p>
                  </div>

                  {/* Tabela 1: quantos clientes, sem valor em R$ */}
                  <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1">
                    Quantidade de clientes por total de compras (entrada + recompras) até hoje
                  </p>
                  <div className="space-y-1 mb-4">
                    {grupo.distribuicaoQtdCompras.map(f => (
                      <div key={f.faixa} className="flex items-center gap-2 text-xs">
                        <span className="w-24 text-slate-500 font-mono whitespace-nowrap">{f.faixa}x no total</span>
                        <div className="flex-1 bg-slate-100 rounded-full h-2 overflow-hidden">
                          <div className="h-full bg-blue-400 rounded-full" style={{ width: `${f.pct}%` }} />
                        </div>
                        <span className="w-28 text-right text-slate-600 whitespace-nowrap">{f.quantidade} clientes ({fmtPct(f.pct)})</span>
                      </div>
                    ))}
                  </div>

                  {/* Tabela 2: faturamento por posição do MÊS de compra — nunca soma 2 posições na mesma linha */}
                  <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1">
                    Faturamento por posição do mês de compra (não é somatório entre linhas)
                  </p>
                  <p className="text-[10px] text-slate-400 mb-2 leading-snug">
                    Cada pedido entra em UMA única linha, pelo mês em que caiu na sequência do cliente (o mês da {rotuloEntrada} é sempre o "1º mês", mesmo que o cliente tenha comprado mais de uma vez nesse mês).
                    "2º mês com compra" = só o valor dos pedidos feitos no primeiro mês SEGUINTE ao de entrada em que o cliente comprou de novo. "3º mês" = valor dos pedidos do segundo mês seguinte com compra. "4º mês em diante" = valor dos pedidos do terceiro mês seguinte com compra e de todos os posteriores, somados entre si (mas nunca com o 1º/2º/3º).
                    Usa granularidade de MÊS (não de pedido individual) de propósito, para bater com o "Fat. Novos" do relatório de Aquisição — que também soma tudo o que o cliente comprou no mês em que foi conquistado como uma coisa só.
                    A soma das 4 linhas bate exatamente com o faturamento total do grupo desde a entrada até hoje.
                  </p>
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200">
                        <th className="text-left font-bold text-slate-500 uppercase text-[9px] py-1 pr-1">Posição do mês</th>
                        <th className="text-right font-bold text-slate-500 uppercase text-[9px] py-1 px-1">Qtd. pedidos</th>
                        <th className="text-right font-bold text-slate-800 uppercase text-[9px] py-1 pl-1">Faturamento SÓ desta posição</th>
                      </tr>
                    </thead>
                    <tbody>
                      {grupo.faturamentoPorPosicaoCompra.map(p => (
                        <tr key={p.posicao} className="border-b border-slate-50 last:border-0">
                          <td className="py-1.5 pr-1 font-mono text-slate-700 font-bold whitespace-nowrap">{labelPosicao[p.posicao]}</td>
                          <td className="py-1.5 px-1 text-right text-slate-600 whitespace-nowrap">{p.qtdPedidos} pedidos</td>
                          <td className="py-1.5 pl-1 text-right text-slate-800 font-mono font-bold whitespace-nowrap">{fmtBrl(p.faturamento)}</td>
                        </tr>
                      ))}
                      <tr className="border-t-2 border-slate-300 font-bold">
                        <td className="py-1.5 pr-1 text-slate-700">Soma das 4 linhas (= faturamento total do grupo)</td>
                        <td className="py-1.5 px-1 text-right text-slate-700 whitespace-nowrap">{totalPedidosPosicoes} pedidos</td>
                        <td className="py-1.5 pl-1 text-right text-slate-800 font-mono whitespace-nowrap">{fmtBrl(totalFaturamentoPosicoes)}</td>
                      </tr>
                    </tbody>
                  </table>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Vista: Clientes ────────────────────────────────────────────────────────

/** Modal para o vendedor confirmar que entrou em contato com o cliente,
 * com observação livre opcional — fica visível para o gestor na aba Equipe. */
function ConfirmarContatoModal({ cliente, onClose, onConfirm, isPending }: {
  cliente: { empresaKey: string; empresaExibicao: string } | null;
  onClose: () => void;
  onConfirm: (observacao: string) => void;
  isPending: boolean;
}) {
  const [observacao, setObservacao] = useState("");
  useEffect(() => { setObservacao(""); }, [cliente?.empresaKey]);

  return (
    <Dialog open={!!cliente} onOpenChange={v => { if (!v) onClose(); }}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Confirmar contato — {cliente?.empresaExibicao}</DialogTitle>
          <DialogDescription>Registra que você entrou em contato com este cliente. Fica visível para o gestor.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <textarea
            value={observacao} onChange={e => setObservacao(e.target.value)}
            placeholder="O que foi conversado? (opcional)" rows={3}
            className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 resize-none"
          />
          <button
            onClick={() => onConfirm(observacao)}
            disabled={isPending}
            className="w-full py-2 bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white text-sm font-bold rounded-lg"
          >
            {isPending ? "Salvando..." : "Confirmar contato realizado"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function diasAtras(data: string | Date): number {
  const d = typeof data === "string" ? new Date(data) : data;
  return Math.max(0, Math.round((Date.now() - d.getTime()) / 86400000));
}

function VistaClientes({ dataInicial, dataFinal }: { dataInicial: string; dataFinal: string }) {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin" || user?.role === "master" || user?.role === "gestor";
  const [empresaSelecionada, setEmpresaSelecionada] = useState<string | null>(null);
  const [diasMin, setDiasMin] = useState("");
  const [diasMax, setDiasMax] = useState("");
  const [ordenarPorTicket, setOrdenarPorTicket] = useState(false);
  const [filtroVendedor, setFiltroVendedor] = useState("");
  const [contatandoCliente, setContatandoCliente] = useState<{ empresaKey: string; empresaExibicao: string } | null>(null);
  const { data, isLoading, isError, refetch } = trpc.performanceComercial.listarClientesInteligencia.useQuery({ dataInicial, dataFinal });
  const utils = trpc.useUtils();
  const { data: contatos } = trpc.performanceComercial.getContatosClientes.useQuery({ limite: 500 });
  const registrarContatoMut = trpc.performanceComercial.registrarContatoCliente.useMutation({
    onSuccess: () => {
      utils.performanceComercial.getContatosClientes.invalidate();
      setContatandoCliente(null);
    },
  });

  // Vendedor comum vê por padrão só a própria carteira; gestor/admin vê todos
  // e pode trocar — mesmo padrão de client/src/pages/comercial/CRM.tsx.
  useEffect(() => {
    if (user && !isAdmin) setFiltroVendedor(user.name ?? "");
  }, [user, isAdmin]);

  const vendedores = useMemo(() => {
    if (!data) return [];
    return [...new Set(data.map(c => c.vendedor))].sort();
  }, [data]);

  const ultimoContatoPorCliente = useMemo(() => {
    const mapa = new Map<string, { vendedor: string; contatadoEm: string; observacao: string | null }>();
    for (const c of contatos ?? []) {
      const atual = mapa.get(c.empresaKey);
      if (!atual || new Date(c.contatadoEm) > new Date(atual.contatadoEm)) {
        mapa.set(c.empresaKey, { vendedor: c.vendedor, contatadoEm: c.contatadoEm as unknown as string, observacao: c.observacao });
      }
    }
    return mapa;
  }, [contatos]);

  const filtrados = useMemo(() => {
    if (!data) return [];
    const min = diasMin !== "" ? Number(diasMin) : null;
    const max = diasMax !== "" ? Number(diasMax) : null;
    let lista = data.filter(c =>
      (min === null || c.diasDesdeUltimaCompra >= min) &&
      (max === null || c.diasDesdeUltimaCompra <= max) &&
      (filtroVendedor === "" || c.vendedor === filtroVendedor)
    );
    if (ordenarPorTicket) lista = [...lista].sort((a, b) => b.ticketMedioHistorico - a.ticketMedioHistorico);
    return lista;
  }, [data, diasMin, diasMax, ordenarPorTicket, filtroVendedor]);

  const distribuicaoClassificacao = useMemo(() => {
    const contagem: Record<string, number> = {};
    for (const chave of ORDEM_CLASSIFICACOES) contagem[chave] = 0;
    for (const c of filtrados) contagem[c.classificacao] = (contagem[c.classificacao] ?? 0) + 1;
    const total = filtrados.length;
    return ORDEM_CLASSIFICACOES.map(chave => ({
      chave,
      label: CLASSIFICACAO_INFO[chave].label,
      quantidade: contagem[chave],
      pct: total > 0 ? (contagem[chave] / total) * 100 : 0,
    }));
  }, [filtrados]);

  if (isLoading) return <div className="bg-white rounded-xl border border-slate-200 h-64 animate-pulse" />;
  if (isError || !data) {
    return (
      <div className="bg-white rounded-xl border border-red-200 shadow-sm p-10 text-center">
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon"><AlertTriangle /></EmptyMedia>
            <EmptyTitle>Não foi possível carregar os clientes</EmptyTitle>
            <EmptyDescription>A consulta ao histórico local de O.S. falhou. Tente novamente.</EmptyDescription>
          </EmptyHeader>
          <button type="button" onClick={() => void refetch()} className="mt-4 rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
            Tentar novamente
          </button>
        </Empty>
      </div>
    );
  }
  if (data.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-10">
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon"><Users /></EmptyMedia>
            <EmptyTitle>Sem clientes no período</EmptyTitle>
            <EmptyDescription>Nenhuma O.S. válida com cliente e data de aprovação foi encontrada entre {dataInicial} e {dataFinal} no histórico local.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      </div>
    );
  }

  return (
    <div className="space-y-3" id="painel-clientes-print">
      <style>{`
        @media print {
          body * { visibility: hidden; }
          #painel-clientes-print, #painel-clientes-print * { visibility: visible; }
          #painel-clientes-print { position: absolute; left: 0; top: 0; width: 100%; padding: 12px; }
          .no-print { display: none !important; }
        }
      `}</style>

      <div className="no-print bg-white rounded-xl border border-slate-200 shadow-sm p-3 flex flex-wrap items-center gap-3">
        <span className="flex items-center gap-1 text-[11px] font-bold text-slate-500"><SlidersHorizontal className="w-3.5 h-3.5" /> Faixa de dias sem compra:</span>
        <input type="number" min={0} placeholder="mín" value={diasMin} onChange={e => setDiasMin(e.target.value)} className="w-20 text-xs border border-slate-200 rounded-lg px-2 py-1.5" />
        <span className="text-xs text-slate-400">até</span>
        <input type="number" min={0} placeholder="máx" value={diasMax} onChange={e => setDiasMax(e.target.value)} className="w-20 text-xs border border-slate-200 rounded-lg px-2 py-1.5" />
        {(diasMin !== "" || diasMax !== "") && (
          <button onClick={() => { setDiasMin(""); setDiasMax(""); }} className="text-[11px] text-slate-400 hover:text-slate-600 underline">limpar</button>
        )}
        <div className="w-px h-5 bg-slate-200" />
        <UserCheck className="w-3.5 h-3.5 text-slate-400" />
        <select
          value={filtroVendedor}
          onChange={e => setFiltroVendedor(e.target.value)}
          className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 bg-white text-slate-700"
        >
          <option value="">Todos os vendedores</option>
          {vendedores.map(v => <option key={v} value={v}>{v}</option>)}
        </select>
        <div className="w-px h-5 bg-slate-200" />
        <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 cursor-pointer">
          <input type="checkbox" checked={ordenarPorTicket} onChange={e => setOrdenarPorTicket(e.target.checked)} />
          Priorizar por faturamento médio (ticket histórico)
        </label>
        <div className="flex-1" />
        <button
          onClick={() => window.print()}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-700 hover:bg-slate-800 text-white text-xs font-bold rounded-lg"
        >
          <Printer className="w-3.5 h-3.5" /> Imprimir PDF
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
        <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-700">Visão geral por classificação</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {filtroVendedor ? `Carteira de ${filtroVendedor}` : "Toda a carteira"} — {fmtNum(filtrados.length)} cliente{filtrados.length === 1 ? "" : "s"} no período selecionado{(diasMin !== "" || diasMax !== "") ? ", já considerando a faixa de dias sem compra" : ""}.
            </p>
          </div>
        </div>

        {filtrados.length === 0 ? (
          <p className="text-xs text-slate-400 py-6 text-center">Sem clientes para montar o gráfico com os filtros atuais.</p>
        ) : (
          <div className="grid md:grid-cols-[minmax(0,260px)_1fr] gap-6 items-center">
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={distribuicaoClassificacao.filter(d => d.quantidade > 0)}
                    dataKey="quantidade"
                    nameKey="label"
                    innerRadius={45}
                    outerRadius={80}
                    paddingAngle={2}
                  >
                    {distribuicaoClassificacao.filter(d => d.quantidade > 0).map(d => (
                      <Cell key={d.chave} fill={CLASSIFICACAO_INFO[d.chave].corHex} />
                    ))}
                  </Pie>
                  <ChartTooltip formatter={(value: number, _name, item: any) => [`${value} (${fmtPct(item.payload.pct)})`, item.payload.label]} />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="space-y-2">
              {distribuicaoClassificacao.map(d => (
                <div key={d.chave} className="flex items-start gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-full mt-1 shrink-0" style={{ backgroundColor: CLASSIFICACAO_INFO[d.chave].corHex }} />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-700">
                      {CLASSIFICACAO_INFO[d.chave].icone} {d.label} — {fmtNum(d.quantidade)} <span className="font-normal text-slate-400">({fmtPct(d.pct)})</span>
                    </p>
                    <p className="text-[11px] text-slate-500 leading-relaxed">{CLASSIFICACAO_INFO[d.chave].descricao}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100">
          <h3 className="text-sm font-bold text-slate-700">Clientes ({filtrados.length}{filtrados.length !== data.length ? ` de ${data.length}` : ""})</h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Clique em um cliente para ver a ficha completa. {ordenarPorTicket ? "Ordenado por faturamento médio histórico." : "Ordenado por quem precisa de mais atenção primeiro."}
          </p>
        </div>
        {filtrados.length === 0 ? (
          <div className="p-8"><Empty><EmptyHeader><EmptyTitle>Nenhum cliente nessa faixa de dias</EmptyTitle></EmptyHeader></Empty></div>
        ) : (
          <Table className="text-xs">
            <TableHeader>
              <TableRow>
                <TableHead>Cliente</TableHead>
                <TableHead>Vendedor</TableHead>
                <TableHead>Classificação</TableHead>
                <TableHead>Probabilidade</TableHead>
                <TableHead className="text-right">Valor no período</TableHead>
                <TableHead className="text-right">Ticket médio histórico</TableHead>
                <TableHead className="text-right">Dias desde última compra</TableHead>
                <TableHead className="text-right">Razão de atraso</TableHead>
                <TableHead>Último contato</TableHead>
                <TableHead className="no-print" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtrados.map(c => {
                const contato = ultimoContatoPorCliente.get(c.empresaKey);
                return (
                  <TableRow key={c.empresaKey} className="cursor-pointer hover:bg-slate-50" onClick={() => setEmpresaSelecionada(c.empresaKey)}>
                    <TableCell className="font-semibold">{c.empresaExibicao}</TableCell>
                    <TableCell className="text-slate-500">{c.vendedor}</TableCell>
                    <TableCell>
                      <Badge className={CLASSIFICACAO_INFO[c.classificacao]?.cor ?? ""}>
                        {CLASSIFICACAO_INFO[c.classificacao]?.icone} {CLASSIFICACAO_INFO[c.classificacao]?.label}
                      </Badge>
                    </TableCell>
                    <TableCell><ProbabilidadeBadge p={c.probabilidadeCompra} explicacao={c.probabilidadeExplicacao} /></TableCell>
                    <TableCell className="text-right">{fmtBrl(c.valorJanelaAtual)}</TableCell>
                    <TableCell className="text-right font-semibold">{fmtBrl(c.ticketMedioHistorico)}</TableCell>
                    <TableCell className="text-right">{c.diasDesdeUltimaCompra}</TableCell>
                    <TableCell className="text-right">{c.razaoAtraso !== null ? `${c.razaoAtraso.toFixed(1)}x` : "—"}</TableCell>
                    <TableCell onClick={e => e.stopPropagation()}>
                      {contato ? (
                        <TooltipProvider>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className="inline-flex items-center gap-1 text-emerald-700 cursor-default">
                                <CheckCircle2 className="w-3 h-3" /> {contato.vendedor} · há {diasAtras(contato.contatadoEm)}d
                              </span>
                            </TooltipTrigger>
                            {contato.observacao && (
                              <TooltipContent side="top" className="text-xs max-w-[240px]">{contato.observacao}</TooltipContent>
                            )}
                          </Tooltip>
                        </TooltipProvider>
                      ) : (
                        <span className="text-slate-300">Sem registro</span>
                      )}
                    </TableCell>
                    <TableCell className="no-print" onClick={e => e.stopPropagation()}>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setContatandoCliente({ empresaKey: c.empresaKey, empresaExibicao: c.empresaExibicao })}
                          className="flex items-center gap-1 px-2 py-1 bg-blue-50 text-blue-700 border border-blue-200 rounded-lg text-[10px] font-bold hover:bg-blue-100 whitespace-nowrap"
                        >
                          <MessageSquareText className="w-3 h-3" /> Confirmar contato
                        </button>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-300 cursor-pointer" onClick={() => setEmpresaSelecionada(c.empresaKey)} />
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
        <FichaClienteModal empresaKey={empresaSelecionada} onClose={() => setEmpresaSelecionada(null)} />
        <ConfirmarContatoModal
          cliente={contatandoCliente}
          isPending={registrarContatoMut.isPending}
          onClose={() => setContatandoCliente(null)}
          onConfirm={observacao => {
            if (!contatandoCliente) return;
            registrarContatoMut.mutate({
              empresaKey: contatandoCliente.empresaKey,
              empresa: contatandoCliente.empresaExibicao,
              observacao: observacao || undefined,
            });
          }}
        />
      </div>
    </div>
  );
}

// ─── Vista: Fila de Ações ──────────────────────────────────────────────────────

/** Modal simples para escolher o resultado do contato ao concluir uma ação —
 * substitui o antigo window.prompt() de texto livre pelas opções estruturadas
 * do enum inteligencia_acao_resultado (seção 8 do prompt de origem). */
function ConcluirAcaoModal({ acaoId, onClose, onConfirm }: {
  acaoId: number | null; onClose: () => void;
  onConfirm: (resultado: string, observacao: string) => void;
}) {
  const [resultado, setResultado] = useState("contato_realizado");
  const [observacao, setObservacao] = useState("");
  useEffect(() => { setResultado("contato_realizado"); setObservacao(""); }, [acaoId]);

  return (
    <Dialog open={acaoId !== null} onOpenChange={v => { if (!v) onClose(); }}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Concluir ação — qual foi o resultado?</DialogTitle>
          <DialogDescription>Use isso depois de já ter contatado o cliente, não antes.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <select value={resultado} onChange={e => setResultado(e.target.value)} className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2">
            {RESULTADO_OPCOES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
          <textarea
            value={observacao} onChange={e => setObservacao(e.target.value)}
            placeholder="Observação (opcional)" rows={2}
            className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 resize-none"
          />
          <button
            onClick={() => onConfirm(resultado, observacao)}
            className="w-full py-2 bg-green-600 hover:bg-green-700 text-white text-sm font-bold rounded-lg"
          >
            Confirmar conclusão
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function VistaFilaAcoes() {
  const [filtroStatus, setFiltroStatus] = useState<string>("pendente");
  const [filtroVendedor, setFiltroVendedor] = useState<string>("");
  const [concluindoId, setConcluindoId] = useState<number | null>(null);
  const [gerandoPdf, setGerandoPdf] = useState(false);
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.performanceComercial.getFilaAcoesClientes.useQuery({
    status: (filtroStatus as any) || undefined,
    vendedor: filtroVendedor || undefined,
  });
  const { data: vendedores } = trpc.performanceComercial.getVendedoresFilaAcoes.useQuery();
  const atualizarMut = trpc.performanceComercial.atualizarAcaoCliente.useMutation({
    onSuccess: () => utils.performanceComercial.getFilaAcoesClientes.invalidate(),
  });
  const gerarPdfMut = trpc.performanceComercial.gerarFilaAcoesPdf.useMutation({
    onSuccess: (res) => {
      const binario = atob(res.pdfBase64);
      const bytes = new Uint8Array(binario.length);
      for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      const link = document.createElement("a");
      link.href = url; link.download = res.fileName; link.click();
      URL.revokeObjectURL(url);
      setGerandoPdf(false);
    },
    onError: () => setGerandoPdf(false),
  });

  function handleGerarPdf() {
    setGerandoPdf(true);
    gerarPdfMut.mutate({ status: (filtroStatus as any) || undefined, vendedor: filtroVendedor || undefined });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Filter className="w-3.5 h-3.5 text-slate-400" />
          {["pendente", "adiada", "concluida", "descartada", ""].map(s => (
            <button
              key={s || "todas"}
              onClick={() => setFiltroStatus(s)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                filtroStatus === s ? "bg-blue-600 text-white border-blue-600" : "bg-white text-slate-600 border-slate-200 hover:border-blue-400"
              }`}
            >
              {s === "" ? "Todas" : s === "pendente" ? "Pendentes" : s === "adiada" ? "Adiadas" : s === "concluida" ? "Concluídas" : "Descartadas"}
            </button>
          ))}
          <div className="w-px h-5 bg-slate-200 mx-1" />
          <UserCheck className="w-3.5 h-3.5 text-slate-400" />
          <select
            value={filtroVendedor}
            onChange={e => setFiltroVendedor(e.target.value)}
            className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 bg-white text-slate-700"
          >
            <option value="">Todos os vendedores</option>
            {(vendedores ?? []).map(v => <option key={v} value={v}>{v}</option>)}
          </select>
        </div>
        <button
          onClick={handleGerarPdf}
          disabled={gerandoPdf || !data || data.length === 0}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-600 hover:border-blue-400 hover:text-blue-600 disabled:opacity-50"
        >
          <Download className="w-3.5 h-3.5" /> {gerandoPdf ? "Gerando..." : "Gerar PDF"}
        </button>
      </div>

      {isLoading && <div className="bg-white rounded-xl border border-slate-200 h-40 animate-pulse" />}
      {!isLoading && (!data || data.length === 0) && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-10">
          <Empty><EmptyHeader><EmptyMedia variant="icon"><CheckCircle2 /></EmptyMedia><EmptyTitle>Nenhuma ação nesta situação</EmptyTitle></EmptyHeader></Empty>
        </div>
      )}
      <div className="space-y-3">
        {(data ?? []).map(acao => (
          <div key={acao.id} className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-1 flex-wrap">
                  <Badge className={TIPO_ACAO_INFO[acao.tipo]?.cor ?? ""}>{TIPO_ACAO_INFO[acao.tipo]?.label}</Badge>
                  <span className="text-[10px] text-slate-400 font-mono">prioridade {acao.prioridade}</span>
                  {acao.vendedor && <span className="text-[10px] text-slate-400">· vendedor: {acao.vendedor}</span>}
                </div>
                <p className="text-sm font-bold text-slate-800">{acao.titulo}</p>
                <p className="text-xs text-slate-500 mt-1">{acao.motivo}</p>
                {acao.proximoPasso && <p className="text-xs text-blue-600 mt-1">Próximo passo: {acao.proximoPasso}</p>}
              </div>
              {acao.status === "pendente" && (
                <div className="flex flex-col gap-1.5 shrink-0">
                  <button
                    onClick={() => setConcluindoId(acao.id)}
                    className="flex items-center gap-1 px-2.5 py-1 bg-green-50 text-green-700 border border-green-200 rounded-lg text-[11px] font-bold hover:bg-green-100"
                  >
                    <CheckCircle2 className="w-3 h-3" /> Concluir
                  </button>
                  <button
                    onClick={() => atualizarMut.mutate({ id: acao.id, status: "adiada", prazo: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10) })}
                    className="flex items-center gap-1 px-2.5 py-1 bg-amber-50 text-amber-700 border border-amber-200 rounded-lg text-[11px] font-bold hover:bg-amber-100"
                  >
                    <Clock3 className="w-3 h-3" /> Adiar 7d
                  </button>
                  <button
                    onClick={() => atualizarMut.mutate({ id: acao.id, status: "descartada" })}
                    className="flex items-center gap-1 px-2.5 py-1 bg-slate-50 text-slate-600 border border-slate-200 rounded-lg text-[11px] font-bold hover:bg-slate-100"
                  >
                    <XCircle className="w-3 h-3" /> Descartar
                  </button>
                </div>
              )}
              {acao.status !== "pendente" && (
                <Badge className="bg-slate-100 text-slate-500 border-slate-200">
                  {acao.status === "concluida" ? `Concluída${acao.resultado ? " — " + (RESULTADO_OPCOES.find(r => r.value === acao.resultado)?.label ?? acao.resultado) : ""}` : acao.status === "adiada" ? `Adiada até ${fmtDate(acao.prazo)}` : "Descartada"}
                </Badge>
              )}
            </div>
          </div>
        ))}
      </div>
      <ConcluirAcaoModal
        acaoId={concluindoId}
        onClose={() => setConcluindoId(null)}
        onConfirm={(resultado, observacao) => {
          if (concluindoId === null) return;
          atualizarMut.mutate({ id: concluindoId, status: "concluida", resultado: resultado as any, resultadoObservacao: observacao || undefined });
          setConcluindoId(null);
        }}
      />
    </div>
  );
}

// ─── Vista: Funil de Orçamentos ────────────────────────────────────────────────

/** Soma o `percentual` de data.distribuicaoDias para dias no intervalo
 * [deDias, ateDias] (ambos inclusive) — usado para transformar o gráfico de
 * distribuição em números diretos ("fecha em até X dias: Y%"), já que o
 * usuário achou o gráfico difícil de ler e os cards de percentil (P25-P75,
 * P90, Mín-Máx) pouco úteis no dia a dia (13/09/2026). */
function pctAcumulado(distribuicaoDias: { dias: number; percentual: number }[], deDias: number, ateDias: number): number {
  return distribuicaoDias
    .filter(d => d.dias >= deDias && d.dias <= ateDias)
    .reduce((s, d) => s + d.percentual, 0);
}

// Cores por faixa consistentes com CRM.tsx/ScriptsFaixaPopover (1=amarelo, 2=rosa, 3=laranja).
const FAIXA_OVERLAY_COR: Record<1 | 2 | 3, string> = { 1: "#facc15", 2: "#f472b6", 3: "#fb923c" };

/** Acha o label do balde de distribuicaoDias correspondente a um dia (1-indexado).
 * Dias além do maior balde nomeado caem na cauda ("10+du") — usa o último balde. */
function labelDoDia(dist: { dias: number; label: string }[], dia: number): string | undefined {
  const exato = dist.find(d => d.dias === dia);
  if (exato) return exato.label;
  return dist.length > 0 ? dist[dist.length - 1].label : undefined;
}

function SecaoTempoFollowUp() {
  const { data, isLoading } = trpc.performanceComercial.getTempoOrcamentoPedido.useQuery();
  const { data: faixasConfig } = trpc.crm.getFaixaEtiquetas.useQuery();
  if (isLoading) return <div className="bg-white rounded-xl border border-slate-200 h-40 animate-pulse" />;
  if (!data) return null;

  const dist = data.distribuicaoDias ?? [];
  const ateUmDia = pctAcumulado(dist, 0, 1);
  const ateTresDias = pctAcumulado(dist, 0, 3);
  const ateSeteDias = pctAcumulado(dist, 0, 7);
  const depoisDeSeteDias = Math.max(0, 100 - ateSeteDias);

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="p-4 border-b border-slate-100">
        <h3 className="text-sm font-bold text-slate-700">Prazo de fechamento: orçamento → pedido (dias úteis)</h3>
        <p className="text-xs text-slate-400 mt-0.5">
          Quanto tempo, em dias úteis (seg-sex), leva entre o orçamento ser aberto e virar pedido — use isso para calibrar até quando um follow-up ainda faz sentido.
        </p>
        <p className="text-xs text-amber-600 mt-1">
          Aproximação: o ERP não guarda o vínculo direto entre orçamento e pedido — este número casa cada orçamento aprovado com a OS mais próxima da mesma empresa, dentro de {JANELA_MAXIMA_DIAS_LABEL} dias corridos. Não desconta feriados, só fins de semana. Trate como estimativa, não fato confirmado.
        </p>
      </div>
      {data.amostra === 0 ? (
        <div className="p-6 text-xs text-slate-400">Amostra insuficiente para calcular (nenhum orçamento pareado com uma OS).</div>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4 p-4">
            <KpiCard icon={Clock3} label="Mediana" value={data.medianaDias !== null ? `${Math.round(data.medianaDias)}du` : "—"} sub="Metade fecha em até este prazo" color="#0ea5e9" />
            <KpiCard icon={Clock3} label="Fecha em até 1 dia" value={dist.length > 0 ? fmtPct(ateUmDia) : "—"} sub="Dos casos decididos" color="#0ea5e9" />
            <KpiCard icon={Clock3} label="Fecha em até 3 dias" value={dist.length > 0 ? fmtPct(ateTresDias) : "—"} sub="Acumulado desde o dia 0" color="#38bdf8" />
            <KpiCard icon={Clock3} label="Fecha em até 7 dias" value={dist.length > 0 ? fmtPct(ateSeteDias) : "—"} sub="Acumulado desde o dia 0" color="#8b5cf6" />
            <KpiCard icon={Clock3} label="Depois de 7 dias" value={dist.length > 0 ? fmtPct(depoisDeSeteDias) : "—"} sub={data.maxDias !== null ? `Cauda longa — até ${data.maxDias}du no pior caso` : "Cauda longa"} color="#f59e0b" />
            <KpiCard icon={Clock3} label="Taxa de pareamento" value={data.taxaPareamentoPct !== null ? fmtPct(data.taxaPareamentoPct) : "—"} sub={`Amostra: ${data.amostra} de ${data.totalOrcamentosGanhos}`} color={data.taxaPareamentoPct && data.taxaPareamentoPct >= 50 ? "#22c55e" : "#f59e0b"} />
          </div>
          {data.distribuicaoDias && data.distribuicaoDias.length > 0 && (
            <div className="px-4 pb-4">
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">
                Distribuição: % dos casos que fecham em cada dia útil
              </p>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={data.distribuicaoDias} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#94a3b8" }} />
                  <YAxis
                    tick={{ fontSize: 10, fill: "#94a3b8" }}
                    tickFormatter={v => `${v}%`}
                    width={36}
                  />
                  <ChartTooltip
                    formatter={(v: number, _n, item: any) => [`${v.toFixed(1)}% (${item.payload.quantidade} casos)`, "% da amostra"]}
                    labelFormatter={label => `Fecha em ${label}`}
                    contentStyle={{ fontSize: 11, borderRadius: 8 }}
                  />
                  <Bar dataKey="percentual" radius={[3, 3, 0, 0]}>
                    {data.distribuicaoDias.map((d, i) => (
                      <Cell key={i} fill={d.dias === 0 ? "#0ea5e9" : "#38bdf8"} />
                    ))}
                  </Bar>
                  {faixasConfig && ([1, 2, 3] as const).map(n => {
                    const f = faixasConfig[n];
                    const x1 = labelDoDia(dist, f.diasInicio);
                    const x2 = labelDoDia(dist, f.diasFim);
                    if (!x1 || !x2) return null;
                    return (
                      <ReferenceArea
                        key={n}
                        x1={x1}
                        x2={x2}
                        fill={FAIXA_OVERLAY_COR[n]}
                        fillOpacity={0.14}
                        stroke={FAIXA_OVERLAY_COR[n]}
                        strokeOpacity={0.4}
                        ifOverflow="extendDomain"
                        label={{ value: f.label, position: "insideTop", fontSize: 9, fill: FAIXA_OVERLAY_COR[n] }}
                      />
                    );
                  })}
                </BarChart>
              </ResponsiveContainer>
              <p className="text-[10px] text-slate-400 mt-1">
                Último balde ("{data.distribuicaoDias[data.distribuicaoDias.length - 1].label}") agrupa toda a cauda longa.
                {faixasConfig && " As faixas sombreadas mostram as faixas de follow-up configuradas atualmente (editável abaixo)."}
              </p>
            </div>
          )}
          {data.sugestaoFollowUpDias && (
            <div className="px-4 pb-4">
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">Prazo sugerido de follow-up (dias úteis, baseado nos percentis reais)</p>
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-blue-50 rounded-lg p-3 text-center">
                  <p className="text-lg font-bold text-blue-700">{data.sugestaoFollowUpDias.primeiro}du</p>
                  <p className="text-[10px] text-blue-500">1º contato</p>
                </div>
                <div className="bg-blue-50 rounded-lg p-3 text-center">
                  <p className="text-lg font-bold text-blue-700">{data.sugestaoFollowUpDias.segundo}du</p>
                  <p className="text-[10px] text-blue-500">2º contato</p>
                </div>
                <div className="bg-blue-50 rounded-lg p-3 text-center">
                  <p className="text-lg font-bold text-blue-700">{data.sugestaoFollowUpDias.terceiro}du</p>
                  <p className="text-[10px] text-blue-500">3º contato (último antes de considerar perdido)</p>
                </div>
              </div>
            </div>
          )}
          <div className="px-4 pb-4 pt-1 border-t border-slate-100">
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">
              Faixas de follow-up do CRM — ajuste com base na distribuição acima
            </p>
            <FaixaDiasConfigForm variant="compact" />
          </div>
        </>
      )}
    </div>
  );
}

function SecaoConversaoPorFaixaTicket() {
  const { data, isLoading, isError, refetch } = trpc.performanceComercial.getConversaoPorFaixaTicket.useQuery();
  if (isLoading) return <div className="bg-white rounded-xl border border-slate-200 h-40 animate-pulse" />;
  if (isError || !data) {
    return (
      <div className="bg-white rounded-xl border border-red-200 shadow-sm p-6 text-center">
        <h3 className="text-sm font-bold text-slate-700">Conversão por faixa de tíquete</h3>
        <p className="mt-2 text-sm text-red-600">Não foi possível carregar os orçamentos. Tente novamente.</p>
        <button type="button" onClick={() => void refetch()} className="mt-3 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
          Tentar novamente
        </button>
      </div>
    );
  }
  const totalDecidido = data.reduce((s, f) => s + f.ganhos + f.perdidos, 0);
  if (totalDecidido === 0) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
        <h3 className="text-sm font-bold text-slate-700">Conversão por faixa de tíquete</h3>
        <p className="mt-1 text-xs text-slate-500">Ainda não há orçamentos ganhos ou perdidos suficientes para calcular a conversão por faixa de valor.</p>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="p-4 border-b border-slate-100">
        <h3 className="text-sm font-bold text-slate-700">Conversão por faixa de tíquete</h3>
        <p className="text-xs text-slate-400 mt-0.5">
          Dos orçamentos já decididos (ganhos + perdidos), qual % fecha em cada faixa de valor — quanto maior o tíquete, menor a taxa de fechamento histórica. Esse mesmo efeito também entra como fator no Score de Probabilidade de Compra.
        </p>
      </div>
      <EvolucaoFaixaTicket embedded />
      <div className="grid md:grid-cols-2 gap-4 p-4">
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={data} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
            <XAxis dataKey="faixa" tick={{ fontSize: 9, fill: "#94a3b8" }} interval={0} angle={-20} textAnchor="end" height={50} />
            <YAxis tick={{ fontSize: 10, fill: "#94a3b8" }} tickFormatter={v => `${v}%`} width={36} />
            <ChartTooltip
              formatter={(v: number, _n, item: any) => [`${v.toFixed(1)}% (${item.payload.ganhos}G / ${item.payload.perdidos}P)`, "Conversão"]}
              contentStyle={{ fontSize: 11, borderRadius: 8 }}
            />
            <Bar dataKey="taxaConversaoPct" radius={[3, 3, 0, 0]}>
              {data.map((f, i) => (
                <Cell key={i} fill={f.taxaConversaoPct == null ? "#e2e8f0" : f.taxaConversaoPct >= 45 ? "#22c55e" : f.taxaConversaoPct >= 25 ? "#f59e0b" : "#ef4444"} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
        <Table className="text-xs">
          <TableHeader>
            <TableRow>
              <TableHead>Faixa</TableHead>
              <TableHead className="text-right">Ganhos</TableHead>
              <TableHead className="text-right">Perdidos</TableHead>
              <TableHead className="text-right">Conversão</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map(f => (
              <TableRow key={f.faixa}>
                <TableCell className="font-medium">{f.faixa}</TableCell>
                <TableCell className="text-right">{fmtNum(f.ganhos)}</TableCell>
                <TableCell className="text-right">{fmtNum(f.perdidos)}</TableCell>
                <TableCell className="text-right font-bold">{f.taxaConversaoPct !== null ? fmtPct(f.taxaConversaoPct) : "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function SecaoPerfisConversaoTicket() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin" || user?.role === "master";
  const statusBackfill = trpc.performanceComercial.composicaoOrcamentosBackfillStatus.useQuery(undefined, {
    enabled: isAdmin,
    refetchInterval: query => query.state.data?.running ? 5000 : false,
  });
  const { data, isLoading, isError, refetch } = trpc.performanceComercial.getConversaoPorFaixaTicketPerfis.useQuery(undefined, {
    refetchInterval: statusBackfill.data?.running ? 30_000 : false,
  });
  const iniciarBackfill = trpc.performanceComercial.iniciarBackfillComposicaoOrcamentos.useMutation({
    onSuccess: () => { void statusBackfill.refetch(); },
  });
  useEffect(() => {
    if (statusBackfill.data && !statusBackfill.data.running && statusBackfill.data.total > 0) void refetch();
  }, [statusBackfill.data?.running, statusBackfill.data?.total]);
  if (isLoading) return <div className="bg-white rounded-xl border border-slate-200 h-52 animate-pulse" />;
  if (isError || !data) return (
    <div className="bg-white rounded-xl border border-red-200 p-5 text-center">
      <p className="text-sm text-red-600">Não foi possível carregar os perfis de conversão.</p>
      <button type="button" onClick={() => void refetch()} className="mt-2 text-xs text-blue-600 underline">Tentar novamente</button>
    </div>
  );

  const titulos: Record<string, string> = {
    primeira_compra: "Primeira compra",
    recompra: "Recompra",
    acabamento: "Acabado",
    sem_acabamento: "Semiacabado",
  };
  const perfisCliente = data.filter(item => item.perfil === "primeira_compra" || item.perfil === "recompra");
  const perfisAcabamento = data.filter(item => item.perfil === "acabamento" || item.perfil === "sem_acabamento");
  const totalSemEvidencia = perfisAcabamento[0]?.totalSemEvidencia ?? 0;
  return (
    <div className="space-y-4">
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="p-4 border-b border-slate-100">
        <h3 className="text-sm font-bold text-slate-700">Comparativo de conversão por perfil e tíquete</h3>
        <p className="text-xs text-slate-500 mt-1">Cliente novo = nenhuma O.S. válida anterior ao orçamento; recompra = uma ou mais. Pedido acabado tem pintura, colagem de acrílico, módulos de LED ou instalação de LED; basta um desses itens. Pedido semiacabado tem composição confirmada sem nenhum deles. Composições ainda indisponíveis ficam fora dos dois grupos.</p>
        {isAdmin && statusBackfill.data && statusBackfill.data.pendentes > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2">
            <p className="text-xs text-blue-800">
              {statusBackfill.data.running
                ? `Carga automática de composição: ${statusBackfill.data.consultados} de ${statusBackfill.data.total} consultas; ${statusBackfill.data.gravados} gravadas.`
                : `${fmtNum(statusBackfill.data.pendentes)} orçamentos pendentes; novas cotações são atualizadas automaticamente.`}
              {(statusBackfill.data.semDetalhe > 0 || statusBackfill.data.falhas > 0) && ` ${statusBackfill.data.semDetalhe} sem detalhe e ${statusBackfill.data.falhas} falhas na última rodada.`}
            </p>
            {!statusBackfill.data.running && (
              <button
                type="button"
                disabled={iniciarBackfill.isPending}
                onClick={() => iniciarBackfill.mutate()}
                className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {iniciarBackfill.isPending ? "Iniciando…" : "Tentar agora"}
              </button>
            )}
          </div>
        )}
      </div>
      <div className="grid xl:grid-cols-2 gap-0">
        {[{ label: "Perfil do cliente", rows: perfisCliente }, { label: "Acabamento", rows: perfisAcabamento }].map(grupo => (
          <section key={grupo.label} className="p-4 border-b xl:border-b-0 xl:border-r last:border-r-0 border-slate-100">
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-3">
              {grupo.label}
              {grupo.label === "Acabamento" && totalSemEvidencia > 0 && (
                <span className="ml-2 normal-case font-normal text-amber-700">
                  · {fmtNum(totalSemEvidencia)} decisões sem evidência de composição
                </span>
              )}
            </h4>
            <div className="grid sm:grid-cols-2 gap-3">
              {grupo.rows.map(perfil => (
                <div key={perfil.perfil} className="rounded-lg border border-slate-200 overflow-hidden">
                  <div className="min-h-20 px-3 py-2 bg-slate-50 border-b border-slate-100 flex flex-col justify-between gap-1">
                    <p className="text-xs font-bold text-slate-700">{titulos[perfil.perfil]}</p>
                    <div className="space-y-0.5">
                      <p className="text-[10px] leading-4 text-slate-500 tabular-nums">{fmtNum(perfil.totalClassificado)} decisões classificadas</p>
                      {perfil.totalSemPerfilCliente > 0 && <p className="text-[10px] leading-4 text-slate-500 tabular-nums">{fmtNum(perfil.totalSemPerfilCliente)} sem data ou cliente para classificar</p>}
                    </div>
                  </div>
                  <div className="grid grid-cols-[minmax(0,1fr)_4rem_5.5rem] items-center gap-x-2 border-b border-slate-100 bg-white px-3 py-1.5 text-[9px] font-semibold uppercase tracking-wide text-slate-400">
                    <span>Faixa</span>
                    <span className="text-right">Conv.</span>
                    <span className="text-right">G / P</span>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {perfil.faixas.map(faixa => (
                      <div key={faixa.faixa} className="grid grid-cols-[minmax(0,1fr)_4rem_5.5rem] items-center gap-x-2 px-3 py-1.5 text-[11px] tabular-nums">
                        <span className="min-w-0 text-slate-600">{faixa.faixa}</span>
                        <span className="text-right font-semibold text-slate-800">{faixa.taxaConversaoPct !== null ? fmtPct(faixa.taxaConversaoPct) : "—"}</span>
                        <span className="whitespace-nowrap text-right text-slate-400">{faixa.ganhos}G / {faixa.perdidos}P</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
    <section className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 sm:p-5" aria-labelledby="pedidos-ate-750-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id="pedidos-ate-750-title" className="text-base font-bold text-slate-800">Estrutura do faturamento e risco operacional</h3>
          <p className="mt-1 text-xs leading-5 text-slate-500">Pedidos de até R$ 750 e participação de cada tipo de fornecimento na receita.</p>
        </div>
        <span className="rounded-full bg-amber-50 px-3 py-1 text-[11px] font-semibold text-amber-800">Corte dos dados: 20/12/2026</span>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2" aria-label="Comparação de pedidos até R$ 750 por ano">
        {[
          { ano: "2025", quantidade: "529 de 1.562 O.S.", pedidos: 33.9, receita: 6.0, valor: "R$ 184.194,06", ticket: "R$ 348" },
          { ano: "2026", quantidade: "571 de 1.659 O.S. faturadas até 20/12", pedidos: 34.4, receita: 5.1, valor: "R$ 199.440,63", ticket: "R$ 349" },
        ].map(ano => (
          <div key={ano.ano} className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <div className="flex items-baseline justify-between gap-2">
              <h4 className="text-sm font-bold text-slate-800">{ano.ano}</h4>
              <span className="text-[11px] text-slate-500">{ano.quantidade}</span>
            </div>
            <div className="mt-3 space-y-3">
              {[
                { label: "Dos pedidos", value: ano.pedidos, color: "bg-blue-600" },
                { label: "Da receita", value: ano.receita, color: "bg-amber-500" },
              ].map(metrica => (
                <div key={metrica.label}>
                  <div className="mb-1 flex justify-between text-[11px]">
                    <span className="text-slate-600">{metrica.label}</span>
                    <span className="font-bold tabular-nums text-slate-800">{metrica.value.toFixed(1).replace(".", ",")}%</span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-slate-200" role="img" aria-label={`${metrica.label}: ${metrica.value}%`}>
                    <div className={`h-full rounded-full ${metrica.color}`} style={{ width: `${metrica.value}%` }} />
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-3 text-[11px] text-slate-500">Faturamento da faixa: <strong className="text-slate-700">{ano.valor}</strong> · tíquete médio: <strong className="text-slate-700">{ano.ticket}</strong></p>
          </div>
        ))}
      </div>

      <div className="mt-4 rounded-lg border border-slate-200 p-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h4 className="text-xs font-bold text-slate-700">Participação no faturamento por tipo de pedido</h4>
          <p className="text-[10px] text-slate-500">O.S. entregues agrupadas pela data de aprovação</p>
        </div>
        <div className="mt-3 space-y-3">
          {[
            { ano: "2025", total: 4217541.00, semi: 65.03, acabado: 34.42, avulso: 0.55, semiValor: 2742675.68, acabadoValor: 1451865.70, avulsoValor: 22999.62 },
            { ano: "2026", total: 3865967.19, semi: 58.75, acabado: 40.41, avulso: 0.84, semiValor: 2271277.23, acabadoValor: 1562237.90, avulsoValor: 32452.06 },
          ].map(ano => (
            <div key={ano.ano} className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-2 pl-[3.25rem]">
                <span className="text-xs font-semibold text-slate-600">{ano.ano}</span>
                <span className="text-[11px] text-slate-600">Faturamento total: <strong className="tabular-nums text-slate-900">{fmtBrl(ano.total)}</strong></span>
              </div>
              <div className="grid grid-cols-[2.5rem_minmax(0,1fr)] items-center gap-3">
                <span className="text-xs font-semibold text-slate-600">{ano.ano}</span>
                <div className="flex h-7 overflow-hidden rounded-md bg-slate-100" role="img" aria-label={`${ano.ano}: semiacabados ${ano.semi}%, acabados operacionais ${ano.acabado}%, LED avulso ${ano.avulso}%`}>
                  <div className="flex items-center justify-center bg-sky-600 px-1 text-[10px] font-semibold text-white" style={{ width: `${ano.semi}%` }}>{ano.semi.toFixed(1).replace(".", ",")}% semiacabado</div>
                  <div className="flex items-center justify-center bg-violet-600 px-1 text-[10px] font-semibold text-white" style={{ width: `${ano.acabado}%` }}>{ano.acabado.toFixed(1).replace(".", ",")}% acabado</div>
                  <div className="bg-slate-400" style={{ width: `${ano.avulso}%` }} />
                </div>
              </div>
              <div className="ml-[3.25rem] grid gap-2 text-[10px] leading-4 sm:grid-cols-3">
                <div className="rounded-md bg-sky-50 px-2 py-1.5 text-sky-900">Semiacabado <strong className="tabular-nums">{ano.semi.toFixed(2).replace(".", ",")}% | {fmtBrl(ano.semiValor)}</strong></div>
                <div className="rounded-md bg-violet-50 px-2 py-1.5 text-violet-900">Acabado operacional <strong className="tabular-nums">{ano.acabado.toFixed(2).replace(".", ",")}% | {fmtBrl(ano.acabadoValor)}</strong></div>
                <div className="rounded-md bg-slate-100 px-2 py-1.5 text-slate-700">LED avulso <strong className="tabular-nums">{ano.avulso.toFixed(2).replace(".", ",")}% | {fmtBrl(ano.avulsoValor)}</strong></div>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-slate-500">
          <span><i className="mr-1 inline-block h-2 w-2 rounded-sm bg-sky-600" />Semiacabado</span>
          <span><i className="mr-1 inline-block h-2 w-2 rounded-sm bg-violet-600" />Acabado operacional: pintura e/ou LED aplicado</span>
          <span><i className="mr-1 inline-block h-2 w-2 rounded-sm bg-slate-400" />LED na composicao sem servico de instalacao de LED</span>
        </div>
        <p className="mt-2 text-[10px] leading-4 text-slate-500">Classificacao exclusiva por O.S.: cada pedido entra em uma categoria. LED avulso identifica LED na composicao sem servico de instalacao; as tres categorias somam o faturamento total anual.</p>
      </div>

      <aside className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3" aria-label="Risco operacional dos pedidos de baixo valor">
        <h4 className="text-xs font-bold text-amber-900">Risco para a operação</h4>
        <p className="mt-1 text-xs leading-5 text-amber-900">
          Cerca de 1 em cada 3 O.S. faturadas fica até R$ 750, mas essa faixa traz somente 5% a 6% da receita. Se cada pedido barato consome tempo de venda, engenharia, preparação, produção e expedição sem cobrança proporcional, pode ocupar uma parcela grande da estrutura e reduzir a margem disponível para pedidos maiores. Os dados mostram a exposição, mas ainda não medem horas e custo por centro; portanto, não provam prejuízo nem que esses pedidos consumam toda a capacidade.
        </p>
        <p className="mt-2 text-[11px] font-medium text-amber-950">Próximo indicador: contribuição por pedido e por hora em cada centro, incluindo setup, materiais, acabamento e retrabalho.</p>
      </aside>
      <section className="mt-4 rounded-xl border border-amber-200 bg-white p-4" aria-labelledby="pedidos-ate-750-title">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h4 id="pedidos-ate-750-title" className="text-sm font-bold text-slate-800">Pedidos faturados até R$ 750 - análise anual</h4>
          <span className="text-[10px] text-slate-500">Data de faturamento; 2026 até 20/12</span>
        </div>
        <p className="mt-1 text-xs leading-5 text-slate-600">A faixa representa aproximadamente um terço das O.S. faturadas, mas responde por apenas 5% a 6% da receita anual. O volume merece acompanhamento por margem de contribuição e horas consumidas por centro de custo.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-baseline justify-between gap-2"><h5 className="font-bold text-slate-800">2025</h5><span className="text-[10px] text-slate-500">529 de 1.562 O.S.</span></div>
            <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
              <div><span className="block text-slate-500">Participação nos pedidos</span><strong className="text-slate-800">33,9%</strong></div>
              <div><span className="block text-slate-500">Faturamento da faixa</span><strong className="text-slate-800">R$ 184.194,06 (6,0%)</strong></div>
              <div><span className="block text-slate-500">Ticket médio</span><strong className="text-slate-800">R$ 348</strong></div>
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-baseline justify-between gap-2"><h5 className="font-bold text-slate-800">2026</h5><span className="text-[10px] text-slate-500">571 de 1.659 O.S. até 20/12</span></div>
            <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
              <div><span className="block text-slate-500">Participação nos pedidos</span><strong className="text-slate-800">34,4%</strong></div>
              <div><span className="block text-slate-500">Faturamento da faixa</span><strong className="text-slate-800">R$ 199.440,63 (5,1%)</strong></div>
              <div><span className="block text-slate-500">Ticket médio</span><strong className="text-slate-800">R$ 349</strong></div>
            </div>
          </div>
        </div>
        <p className="mt-2 text-[10px] leading-4 text-slate-500">Baixa receita por pedido não prova prejuízo por si só. O efeito econômico depende do custo variável, do tempo de atendimento e produção, do setup e do retrabalho.</p>
      </section>
      <SimuladorPisoTicket />
      <p className="mt-3 text-[10px] leading-4 text-slate-400">A análise de até R$ 750 considera O.S. pela data de faturamento. A composição por acabamento considera O.S. entregues pela data de aprovação e usa o conceito operacional de acabamento.</p>
    </section>
    </div>
  );
}

function SimuladorPisoTicket() {
  const [participacaoExcecoes, setParticipacaoExcecoes] = useState(0);
  const [retencaoPedidos, setRetencaoPedidos] = useState(100);
  const anos = [
    { ano: "2025", pedidos: 529, receitaAtual: 184194.06 },
    { ano: "2026", pedidos: 571, receitaAtual: 199440.63 },
  ];
  const pisoMedio = 750 * (1 - participacaoExcecoes / 100) + 500 * (participacaoExcecoes / 100);

  return (
    <section className="mt-4 rounded-xl border border-blue-200 bg-blue-50/40 p-4" aria-labelledby="simulador-piso-ticket-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 id="simulador-piso-ticket-title" className="text-sm font-bold text-slate-800">Simulador de piso mínimo</h4>
          <p className="mt-1 text-xs leading-5 text-slate-600">Compare a receita atual dos pedidos até R$ 750 com um piso de R$ 750, reduzido para R$ 500 nas exceções.</p>
        </div>
        <span className="rounded-full bg-white px-3 py-1 text-[11px] font-semibold text-blue-800">Pisos testados: R$ 750 · exceções: R$ 500</span>
      </div>
      <p className="mt-2 text-[10px] leading-4 text-slate-500">O cenário abre com 0% de exceções e 100% de retenção para mostrar o teto de faturamento bruto. Ajuste os controles para testar outras hipóteses.</p>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-3">
          <label className="block">
            <span className="flex justify-between gap-3 text-xs font-semibold text-slate-700">
              <span>Pedidos da faixa que entram na exceção</span>
              <output className="tabular-nums">{participacaoExcecoes}%</output>
            </span>
            <input type="range" min="0" max="100" step="5" value={participacaoExcecoes} onChange={event => setParticipacaoExcecoes(Number(event.target.value))} className="mt-2 w-full accent-blue-600" aria-label="Percentual de pedidos até R$ 750 que pertencem às categorias de exceção" />
            <span className="mt-1 block text-[10px] leading-4 text-slate-500">PVC Expandido Cru, Acrílico e ACM Recortados. A participação real ainda não está identificada.</span>
          </label>
          <label className="block">
            <span className="flex justify-between gap-3 text-xs font-semibold text-slate-700">
              <span>Pedidos que continuariam após o reajuste</span>
              <output className="tabular-nums">{retencaoPedidos}%</output>
            </span>
            <input type="range" min="0" max="100" step="5" value={retencaoPedidos} onChange={event => setRetencaoPedidos(Number(event.target.value))} className="mt-2 w-full accent-emerald-600" aria-label="Percentual dos pedidos que continuariam após a mudança do piso" />
            <span className="mt-1 block text-[10px] leading-4 text-slate-500">Os pedidos que não permanecerem são considerados sem faturamento neste cenário.</span>
          </label>
          <div className="rounded-md bg-slate-50 p-2 text-[10px] leading-4 text-slate-500">
            O piso médio simulado fica em <strong className="text-slate-700">{fmtBrl(pisoMedio)}</strong>, conforme a proporção de exceções escolhida.
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {anos.map(ano => {
            const pedidosMantidos = Math.round(ano.pedidos * retencaoPedidos / 100);
            const pisoReceita = pedidosMantidos * pisoMedio;
            const variacao = pisoReceita - ano.receitaAtual;
            const retencaoEquilibrio = Math.min(100, ano.receitaAtual / (ano.pedidos * pisoMedio) * 100);
            const maxReceita = Math.max(ano.receitaAtual, pisoReceita, 1);
            return (
              <div key={ano.ano} className="rounded-lg border border-slate-200 bg-white p-3">
                <div className="flex items-center justify-between gap-2">
                  <h5 className="text-sm font-bold text-slate-800">{ano.ano}</h5>
                  <span className="text-[10px] text-slate-500">{fmtNum(pedidosMantidos)} de {fmtNum(ano.pedidos)} O.S. mantidas</span>
                </div>
                <div className="mt-3 space-y-2.5">
                  {[
                    { label: "Atual", valor: ano.receitaAtual, cor: "bg-slate-400" },
                    { label: "Com piso", valor: pisoReceita, cor: variacao >= 0 ? "bg-emerald-600" : "bg-rose-500" },
                  ].map(barra => (
                    <div key={barra.label}>
                      <div className="mb-1 flex justify-between gap-2 text-[10px]">
                        <span className="text-slate-500">{barra.label}</span>
                        <strong className="tabular-nums text-slate-700">{fmtBrl(barra.valor)}</strong>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${barra.label}: ${fmtBrl(barra.valor)}`}>
                        <div className={`h-full rounded-full ${barra.cor}`} style={{ width: `${barra.valor / maxReceita * 100}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
                <div className={`mt-3 rounded-md px-2.5 py-2 ${variacao >= 0 ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800"}`}>
                  <p className="text-[10px] font-medium">Variação bruta simulada</p>
                  <p className="text-sm font-bold tabular-nums">{variacao >= 0 ? "+" : "−"}{fmtBrl(Math.abs(variacao))}</p>
                </div>
                <p className="mt-2 text-[10px] leading-4 text-slate-500">Retenção mínima para manter a receita atual da faixa: <strong className="text-slate-700">{fmtPct(retencaoEquilibrio)}</strong></p>
              </div>
            );
          })}
        </div>
      </div>

      <p className="mt-3 text-[10px] leading-4 text-slate-500">Estimativa de faturamento bruto, não de lucro. Para calcular, o modelo aplica o piso escolhido a cada pedido mantido e distribui as exceções pela participação informada. A receita média atual da faixa é usada como referência para as exceções. Composição por produto, tíquete individual e reação real dos clientes ainda precisam ser medidos.</p>
    </section>
  );
}

const JANELA_MAXIMA_DIAS_LABEL = 90;

function VistaFunil() {
  const { data, isLoading } = trpc.performanceComercial.getFunilOrcamentos.useQuery();
  if (isLoading) return <div className="bg-white rounded-xl border border-slate-200 h-64 animate-pulse" />;
  if (!data) return null;

  return (
    <div className="space-y-5">
      <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-700">
        {data.cobertura.observacao} (dados de {data.cobertura.anoInicio === data.cobertura.anoFim ? data.cobertura.anoInicio : `${data.cobertura.anoInicio}–${data.cobertura.anoFim}`})
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KpiCard icon={Percent} label="Taxa de conversão histórica" value={data.taxaConversao.taxaPct !== null ? fmtPct(data.taxaConversao.taxaPct) : "sem decisões"} sub={`${data.taxaConversao.decididoGanho} ganhos / ${data.taxaConversao.decididoPerdido} perdidos`} color="#22c55e" />
        <KpiCard icon={AlertTriangle} label="Decisões vencidas" value={fmtNum(data.decisoesVencidas.quantidade)} sub={fmtBrl(data.decisoesVencidas.valor)} color="#ef4444" />
        <KpiCard icon={HelpCircle} label="Aprovado, depois cancelado" value={fmtNum(data.taxaConversao.aprovadoMasCanceladoDepois)} sub="Fora do cálculo de conversão" color="#94a3b8" />
        <KpiCard icon={Layers} label="Status distintos" value={fmtNum(data.porStatus.length)} sub="Etapas usadas pela equipe" color="#8b5cf6" />
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100"><h3 className="text-sm font-bold text-slate-700">Orçamentos por status</h3></div>
        <Table className="text-xs">
          <TableHeader><TableRow><TableHead>Status</TableHead><TableHead className="text-right">Quantidade</TableHead><TableHead className="text-right">Valor</TableHead></TableRow></TableHeader>
          <TableBody>
            {data.porStatus.map(s => (
              <TableRow key={s.status}><TableCell className="font-semibold">{s.status}</TableCell><TableCell className="text-right">{s.quantidade}</TableCell><TableCell className="text-right">{fmtBrl(s.valor)}</TableCell></TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100"><h3 className="text-sm font-bold text-slate-700">Idade dos orçamentos "Em aberto"</h3></div>
        <Table className="text-xs">
          <TableHeader><TableRow><TableHead>Faixa</TableHead><TableHead className="text-right">Quantidade</TableHead><TableHead className="text-right">Valor</TableHead></TableRow></TableHeader>
          <TableBody>
            {data.emAbertoPorIdadeDias.map(f => (
              <TableRow key={f.faixa}><TableCell>{f.faixa}</TableCell><TableCell className="text-right">{f.quantidade}</TableCell><TableCell className="text-right">{fmtBrl(f.valor)}</TableCell></TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {data.perdasComMotivo.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-100"><h3 className="text-sm font-bold text-slate-700">Perdas com motivo registrado</h3></div>
          <Table className="text-xs">
            <TableHeader><TableRow><TableHead>Motivo</TableHead><TableHead className="text-right">Quantidade</TableHead></TableRow></TableHeader>
            <TableBody>
              {data.perdasComMotivo.map(m => (
                <TableRow key={m.motivo}><TableCell>{m.motivo}</TableCell><TableCell className="text-right">{m.quantidade}</TableCell></TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

// ─── Vista: Previsões ────────────────────────────────────────────────────────

function VistaPrevisoes({ onIrPara, destinosDisponiveis }: { onIrPara: (v: Vista) => void; destinosDisponiveis: Vista[] }) {
  const { data } = trpc.performanceComercial.getPrevisaoComercial.useQuery();

  return (
    <div className="space-y-5">
      <PriceRevenueDashboard />
      <PainelMeta onIrPara={onIrPara} destinosDisponiveis={destinosDisponiveis.filter((v): v is "clientes" | "fila" | "retencao" | "funil" | "crescimento" => v === "clientes" || v === "fila" || v === "retencao" || v === "funil" || v === "crescimento")} />

      <details className="bg-white rounded-xl border border-slate-200 shadow-sm">
        <summary className="cursor-pointer p-4 text-sm font-bold text-slate-700">
          Detalhes técnicos: pedidos já confirmados (30/60/90 dias) e sazonalidade
        </summary>
        {data ? (
          <div className="p-4 pt-0 space-y-5">
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 space-y-1">
              {data.premissas.map((p, i) => <p key={i} className="text-xs text-blue-700">• {p}</p>)}
            </div>
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="p-4 border-b border-slate-100">
                <h3 className="text-sm font-bold text-slate-700">Carteira confirmada × oportunidades abertas (estimativa)</h3>
                <p className="text-xs text-slate-400 mt-0.5">Só as faixas até 30 dias costumam ter valores: os prazos de entrega e a validade dos orçamentos raramente passam disso.</p>
              </div>
              <Table className="text-xs">
                <TableHeader>
                  <TableRow>
                    <TableHead>Faixa (dias)</TableHead>
                    <TableHead className="text-right">Carteira confirmada</TableHead>
                    <TableHead className="text-right">Oportunidades abertas (estimativa)</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.faixas.map(f => (
                    <TableRow key={f.faixa}>
                      <TableCell className="font-semibold">{f.faixa}</TableCell>
                      <TableCell className="text-right">{fmtBrl(f.carteiraConfirmada)}</TableCell>
                      <TableCell className="text-right text-slate-500">{fmtBrl(f.oportunidadesAbertasEstimativa)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                <TableFooter>
                  <TableRow>
                    <TableCell className="font-semibold">Sem prazo definido</TableCell>
                    <TableCell className="text-right">{fmtBrl(data.carteiraConfirmadaSemPrazo)}</TableCell>
                    <TableCell />
                  </TableRow>
                </TableFooter>
              </Table>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="p-4 border-b border-slate-100">
                <h3 className="text-sm font-bold text-slate-700">Referência de sazonalidade (não é parcela somável)</h3>
                <p className="text-xs text-slate-400 mt-0.5">Média do faturamento no mesmo mês em anos anteriores — comparação, não estimativa a somar.</p>
              </div>
              <Table className="text-xs">
                <TableHeader><TableRow><TableHead>Mês</TableHead><TableHead className="text-right">Média histórica</TableHead><TableHead>Anos considerados</TableHead></TableRow></TableHeader>
                <TableBody>
                  {data.estimativaSazonalidade.map(e => (
                    <TableRow key={e.mesAlvo}>
                      <TableCell>{e.mesAlvo}</TableCell>
                      <TableCell className="text-right">{e.mediaHistorica !== null ? fmtBrl(e.mediaHistorica) : "sem histórico"}</TableCell>
                      <TableCell className="text-slate-400">{e.anosConsiderados.join(", ") || "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        ) : (
          <div className="p-4 pt-0 text-xs text-slate-400">Carregando…</div>
        )}
      </details>
    </div>
  );
}

// ─── Vista: Assistente de IA ──────────────────────────────────────────────────

interface MensagemChat { pergunta: string; resposta: string; }

function VistaAssistente({ dataInicial, dataFinal }: { dataInicial: string; dataFinal: string }) {
  const [pergunta, setPergunta] = useState("");
  const [historico, setHistorico] = useState<MensagemChat[]>([]);
  const perguntarMut = trpc.performanceComercial.perguntarInteligenciaClientes.useMutation({
    onSuccess: (res) => setHistorico(h => [...h, { pergunta, resposta: res.resposta }]),
  });

  function enviar() {
    if (!pergunta.trim() || perguntarMut.isPending) return;
    perguntarMut.mutate({ pergunta: pergunta.trim(), dataInicial, dataFinal });
    setPergunta("");
  }

  const SUGESTOES = [
    "Quais clientes eu preciso acompanhar hoje?",
    "Quais clientes aumentaram compras mas estão com margem baixa?",
    "Quanto dos próximos 60 dias está confirmado e quanto é estimativa?",
    "Explique o que é RFM e como foi aplicado aqui.",
  ];

  return (
    <div className="space-y-4">
      <div className="bg-purple-50 border border-purple-200 rounded-lg p-3 text-xs text-purple-700 flex items-start gap-2">
        <Sparkles className="w-3.5 h-3.5 shrink-0 mt-0.5" />
        Responde só com base nos números já calculados para o período selecionado acima — não inventa clientes nem valores. Previsões e prioridades continuam sendo estimativas, não garantias.
      </div>

      {historico.length === 0 && (
        <div className="flex flex-wrap gap-2">
          {SUGESTOES.map(s => (
            <button key={s} onClick={() => setPergunta(s)} className="text-xs px-3 py-1.5 bg-white border border-slate-200 rounded-full text-slate-600 hover:border-purple-300 hover:text-purple-600">
              {s}
            </button>
          ))}
        </div>
      )}

      <div className="space-y-3">
        {historico.map((m, i) => (
          <div key={i} className="space-y-2">
            <div className="bg-blue-50 rounded-lg px-3 py-2 text-xs text-blue-800 self-end max-w-[80%] ml-auto">{m.pergunta}</div>
            <div className="bg-white border border-slate-200 rounded-lg px-3 py-2.5 text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">{m.resposta}</div>
          </div>
        ))}
        {perguntarMut.isPending && <div className="bg-white border border-slate-200 rounded-lg px-3 py-2.5 text-xs text-slate-400 animate-pulse">Pensando...</div>}
        {perguntarMut.isError && <p className="text-xs text-red-600">{(perguntarMut.error as any)?.message ?? "Erro ao perguntar."}</p>}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-3 flex items-center gap-2">
        <input
          value={pergunta}
          onChange={e => setPergunta(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter") enviar(); }}
          placeholder="Pergunte sobre os clientes deste período..."
          className="flex-1 text-sm border-none outline-none"
        />
        <button onClick={enviar} disabled={perguntarMut.isPending || !pergunta.trim()} className="p-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg">
          <Send className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

// ─── Vista: Perfil de Clientes por CNPJ ───────────────────────────────────────

function VistaPerfilCnpj() {
  const [cnpjInputs, setCnpjInputs] = useState<Record<string, string>>({});
  const [dataInicial, setDataInicial] = useState("");
  const [dataFinal, setDataFinal] = useState("");
  const utils = trpc.useUtils();
  const filtroData = { dataInicial: dataInicial || undefined, dataFinal: dataFinal || undefined };
  const { data: agregado, isLoading: loadingAgregado } = trpc.perfilClientesCnpj.getPerfilAgregado.useQuery();
  const { data: semCnpj, isLoading: loadingSemCnpj } = trpc.perfilClientesCnpj.listarClientesSemCnpj.useQuery({ limite: 30, ...filtroData });
  const vincularMut = trpc.perfilClientesCnpj.vincularCnpj.useMutation({
    onSuccess: () => {
      utils.perfilClientesCnpj.getPerfilAgregado.invalidate();
      utils.perfilClientesCnpj.listarClientesSemCnpj.invalidate();
    },
  });
  const sincronizarMut = trpc.perfilClientesCnpj.sincronizarDeErpCache.useMutation({
    onSuccess: () => {
      utils.perfilClientesCnpj.getPerfilAgregado.invalidate();
      utils.perfilClientesCnpj.listarClientesSemCnpj.invalidate();
    },
  });
  const enriquecerMubisysMut = trpc.perfilClientesCnpj.enriquecerViaMubisys.useMutation({
    onSuccess: () => {
      utils.perfilClientesCnpj.getPerfilAgregado.invalidate();
      utils.perfilClientesCnpj.listarClientesSemCnpj.invalidate();
    },
  });

  return (
    <div className="space-y-5">
      <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-700">
        O histórico de pedidos não guarda CNPJ dos clientes — o botão "Preencher automaticamente via MubiSys" consulta a API do ERP ao vivo (que traz o CNPJ de cada cliente) e enriquece direto, sem digitar nada. Todo número aqui é sobre a amostra já vinculada, não a carteira inteira — a cobertura é sempre mostrada.
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">Filtrar por data de compra (opcional — aplica ao vincular e ao preenchimento automático)</p>
        <div className="flex flex-wrap items-center gap-2">
          <input type="date" value={dataInicial} onChange={e => setDataInicial(e.target.value)} className="text-xs border border-slate-200 rounded-lg px-2 py-1.5" />
          <span className="text-xs text-slate-400">até</span>
          <input type="date" value={dataFinal} onChange={e => setDataFinal(e.target.value)} className="text-xs border border-slate-200 rounded-lg px-2 py-1.5" />
          {(dataInicial || dataFinal) && (
            <button onClick={() => { setDataInicial(""); setDataFinal(""); }} className="text-[11px] text-slate-400 hover:text-slate-600 underline">limpar</button>
          )}
          <div className="flex-1" />
          <button
            onClick={() => enriquecerMubisysMut.mutate({ limite: 15, ...filtroData })}
            disabled={enriquecerMubisysMut.isPending}
            className="flex items-center gap-1.5 px-3 py-2 bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white text-xs font-bold rounded-lg"
          >
            <Sparkles className="w-3.5 h-3.5" /> {enriquecerMubisysMut.isPending ? "Consultando o ERP..." : "Preencher automaticamente via MubiSys"}
          </button>
        </div>
        {enriquecerMubisysMut.data && (
          <p className="text-[11px] text-slate-500 mt-2">
            {enriquecerMubisysMut.data.sucessoCnpj} vinculados · {enriquecerMubisysMut.data.pessoaFisica} pessoa física (pulados) · {enriquecerMubisysMut.data.semDocumento} sem documento no ERP · {enriquecerMubisysMut.data.falhaErp} falha ao consultar OS · {enriquecerMubisysMut.data.falhaOpenCnpj} falha ao consultar CNPJ
            {enriquecerMubisysMut.data.restantes > 0 && ` · ${enriquecerMubisysMut.data.restantes} clientes restantes (clique de novo para continuar)`}
          </p>
        )}
        {enriquecerMubisysMut.isError && <p className="text-xs text-red-600 mt-2">{(enriquecerMubisysMut.error as any)?.message}</p>}
      </div>

      {loadingAgregado ? (
        <div className="bg-white rounded-xl border border-slate-200 h-40 animate-pulse" />
      ) : agregado && (
        <>
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Cobertura</p>
                <p className="text-2xl font-bold text-slate-800">{fmtNum(agregado.totalMapeados)} <span className="text-sm text-slate-400 font-normal">de {fmtNum(agregado.totalClientesBase)} clientes ({fmtPct(agregado.coberturaPct)})</span></p>
              </div>
              <button
                onClick={() => sincronizarMut.mutate()}
                disabled={sincronizarMut.isPending}
                className="flex items-center gap-1.5 px-3 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold rounded-lg"
              >
                <Sparkles className="w-3.5 h-3.5" /> {sincronizarMut.isPending ? "Sincronizando..." : "Buscar CNPJs já conhecidos"}
              </button>
            </div>
            {sincronizarMut.data && (
              <p className="text-[11px] text-slate-500 mt-2">
                {sincronizarMut.data.sucesso} vinculados, {sincronizarMut.data.falha} falharam, de {sincronizarMut.data.tentativas} candidatos encontrados.
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <KpiCard icon={CalendarDays} label="Fundadas há 3+ anos" value={agregado.pctIdadeMaior3Anos !== null ? fmtPct(agregado.pctIdadeMaior3Anos) : "—"} sub="Entre os clientes já vinculados" color="#22c55e" />
            <KpiCard icon={UserCheck} label="2+ sócios no QSA" value={agregado.pctDoisOuMaisSocios !== null ? fmtPct(agregado.pctDoisOuMaisSocios) : "—"} sub="Entre os clientes já vinculados" color="#8b5cf6" />
            <KpiCard icon={Users} label="Clientes vinculados" value={fmtNum(agregado.totalMapeados)} sub={`${fmtPct(agregado.coberturaPct)} da carteira`} color="#3b82f6" />
            <KpiCard icon={Trophy} label="Porte mais comum" value={agregado.distribuicaoPorte[0]?.chave ?? "—"} sub={agregado.distribuicaoPorte[0] ? fmtPct(agregado.distribuicaoPorte[0].pct) : ""} color="#f59e0b" />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            {[
              { titulo: "Distribuição por porte", dados: agregado.distribuicaoPorte },
              { titulo: "Distribuição por idade da empresa", dados: agregado.distribuicaoIdade.map(d => ({ chave: d.chave, quantidade: d.quantidade, pct: d.pct })) },
              { titulo: "Natureza jurídica (top 8)", dados: agregado.distribuicaoNaturezaJuridica },
              { titulo: "UF (top 8)", dados: agregado.distribuicaoUf },
            ].map(bloco => (
              <div key={bloco.titulo} className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
                <p className="text-xs font-bold text-slate-600 mb-2">{bloco.titulo}</p>
                {bloco.dados.length === 0 ? <p className="text-xs text-slate-400">Sem dados suficientes.</p> : (
                  <div className="space-y-1.5">
                    {bloco.dados.map(d => (
                      <div key={d.chave} className="flex items-center gap-2 text-xs">
                        <span className="w-28 truncate text-slate-600">{d.chave}</span>
                        <div className="flex-1 bg-slate-100 rounded-full h-2 overflow-hidden">
                          <div className="h-full bg-blue-400 rounded-full" style={{ width: `${d.pct}%` }} />
                        </div>
                        <span className="w-16 text-right text-slate-500">{d.quantidade} ({fmtPct(d.pct)})</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100">
          <h3 className="text-sm font-bold text-slate-700">Vincular CNPJ manualmente</h3>
          <p className="text-xs text-slate-400 mt-0.5">Clientes com maior valor histórico comprado, ainda sem CNPJ vinculado.</p>
        </div>
        {loadingSemCnpj ? <div className="p-6 text-xs text-slate-400">Carregando...</div> : (
          <Table className="text-xs">
            <TableHeader><TableRow><TableHead>Cliente</TableHead><TableHead className="text-right">Valor histórico</TableHead><TableHead>CNPJ</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>
              {(semCnpj ?? []).map(c => (
                <TableRow key={c.empresaKey}>
                  <TableCell className="font-semibold">{c.empresa}</TableCell>
                  <TableCell className="text-right">{fmtBrl(c.valorHistorico)}</TableCell>
                  <TableCell>
                    <input
                      value={cnpjInputs[c.empresaKey] ?? ""}
                      onChange={e => setCnpjInputs(prev => ({ ...prev, [c.empresaKey]: e.target.value }))}
                      placeholder="00.000.000/0001-00"
                      className="w-40 text-xs border border-slate-200 rounded-lg px-2 py-1"
                    />
                  </TableCell>
                  <TableCell>
                    <button
                      onClick={() => vincularMut.mutate({ empresaKey: c.empresaKey, empresaExibicao: c.empresa, cnpj: cnpjInputs[c.empresaKey] ?? "" })}
                      disabled={!cnpjInputs[c.empresaKey] || vincularMut.isPending}
                      className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-[11px] font-bold rounded-lg"
                    >
                      Vincular
                    </button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {vincularMut.isError && <p className="text-xs text-red-600 p-3">{(vincularMut.error as any)?.message}</p>}
      </div>
    </div>
  );
}

// ─── Componente principal ─────────────────────────────────────────────────────

interface InteligenteClientesProps {
  periodo: { inicio: string; fim: string };
  onPeriodoChange: (inicio: string, fim: string) => void;
}

type Vista = "visao-geral" | "crescimento" | "clientes" | "fila" | "retencao" | "funil" | "previsoes" | "assistente" | "perfil-cnpj";

const VISTAS: Array<{ id: Vista; label: string; icon: string }> = [
  { id: "visao-geral", label: "Visão Geral", icon: "📊" },
  { id: "crescimento", label: "Crescimento e Resultado", icon: "📈" },
  { id: "clientes", label: "Clientes", icon: "👥" },
  { id: "fila", label: "Fila de Ações", icon: "✅" },
  { id: "retencao", label: "Retenção", icon: "🔁" },
  { id: "funil", label: "Funil", icon: "🔻" },
  { id: "previsoes", label: "Previsões", icon: "🔮" },
  { id: "assistente", label: "Assistente", icon: "✨" },
  { id: "perfil-cnpj", label: "Perfil (CNPJ)", icon: "🏢" },
];

export default function InteligenteClientes({ periodo, onPeriodoChange }: InteligenteClientesProps) {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin" || user?.role === "master" || user?.role === "gestor";
  const [vista, setVista] = useState<Vista>("visao-geral");
  const [abrirCACRequest, setAbrirCACRequest] = useState(0);
  // "crescimento" fica restrita a admin/master/gestor — mostra CAC, ROI,
  // lucro/prejuízo e ponto de equilíbrio, dado sensível demais pra ficar
  // exposto a qualquer papel que um dia ganhe acesso a Performance Comercial
  // (hoje a página inteira já é admin-only, mas isso é reforço).
  const vistasVisiveis = useMemo(() => VISTAS.filter(v => v.id !== "crescimento" || isAdmin), [isAdmin]);

  const [anoSelecionado, mesFinal] = periodo.fim.split("-").map(Number);
  const ultimoDia = new Date(anoSelecionado, mesFinal, 0).getDate();
  const dataInicial = `${periodo.inicio}-01`;
  const dataFinal = `${periodo.fim}-${pad(ultimoDia)}`;

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-2">
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Período de Análise</p>
            <SeletorPeriodo dataInicial={periodo.inicio} dataFinal={periodo.fim} onChange={onPeriodoChange} />
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setVista("crescimento");
                setAbrirCACRequest(n => n + 1);
              }}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-purple-300 bg-purple-50 px-4 text-sm font-semibold text-purple-800 transition-colors hover:bg-purple-100"
            >
              <Calculator size={16} aria-hidden="true" />
              Lançar CAC
            </button>
          )}
          <p className="text-[11px] text-slate-400 max-w-xs text-right">
            Calculado direto do histórico local de OS (2023–hoje) — sem consulta à API do ERP, sem necessidade de congelar.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl overflow-x-auto">
        {vistasVisiveis.map(v => (
          <button
            key={v.id}
            onClick={() => setVista(v.id)}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition-all whitespace-nowrap ${
              vista === v.id ? "bg-white text-slate-800 shadow-sm" : "text-slate-500 hover:text-slate-700 hover:bg-white/50"
            }`}
          >
            <span>{v.icon}</span><span>{v.label}</span>
          </button>
        ))}
      </div>

      {vista === "visao-geral" && <VistaVisaoGeral dataInicial={dataInicial} dataFinal={dataFinal} />}
      {vista === "crescimento" && isAdmin && <MarketingFinanceiro anoSel={anoSelecionado} dataInicial={dataInicial} dataFinal={dataFinal} abrirCACRequest={abrirCACRequest} />}
      {vista === "clientes" && (
        <div className="space-y-5">
          <SecaoConversaoPorFaixaTicket />
          <SecaoPerfisConversaoTicket />
          <VistaClientes dataInicial={dataInicial} dataFinal={dataFinal} />
        </div>
      )}
      {vista === "fila" && <VistaFilaAcoes />}
      {vista === "retencao" && <VistaRetencao />}
      {vista === "funil" && <VistaFunil />}
      {vista === "previsoes" && <VistaPrevisoes onIrPara={setVista} destinosDisponiveis={isAdmin ? ["clientes", "fila", "retencao", "funil", "crescimento"] : ["clientes", "fila", "retencao", "funil"]} />}
      {vista === "assistente" && <VistaAssistente dataInicial={dataInicial} dataFinal={dataFinal} />}
      {vista === "perfil-cnpj" && <VistaPerfilCnpj />}
    </div>
  );
}
