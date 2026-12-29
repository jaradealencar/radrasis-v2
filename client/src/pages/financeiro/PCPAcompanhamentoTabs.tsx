import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Download,
  Factory,
  LockKeyhole,
  Play,
  Printer,
  RefreshCw,
  ShieldAlert,
  Trash2,
  TrendingUp,
} from "lucide-react";
import { toast } from "sonner";
import { trpc, type RouterOutputs } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  addBusinessDays,
  businessDaysBetween,
  calcularPlanoOrdem,
  dateFromKey,
  formatarDataPcp,
  inicioPeriodo,
  listarAfazeresDoSetor,
  normalizeBusinessDay,
  PCP_STAGES,
  toDateKey,
  toDateKeyPcpTimestamp,
  type PCPOrderPlan,
  type PCPStageKey,
  type PCPStatusSetor,
} from "./pcp-acompanhamento-model";
import "./PCPAcompanhamentoTabs.css";

type Ordem = RouterOutputs["pcp"]["listar"][number];
type OrdemDespachada = RouterOutputs["pcp"]["listarDespachadas"][number];

const stageLabel = new Map(PCP_STAGES.map(stage => [stage.key, stage.label]));
const statusColors: Record<string, string> = {
  concluido: "border-emerald-200 bg-emerald-50 text-emerald-800",
  bloqueado: "border-slate-200 bg-slate-100 text-slate-600",
  em_andamento: "border-amber-200 bg-amber-50 text-amber-900",
  risco: "border-rose-200 bg-rose-50 text-rose-800",
  liberado: "border-cyan-200 bg-cyan-50 text-cyan-900",
};

function labelStatus(status: string): string {
  if (status === "concluido") return "Concluído";
  if (status === "bloqueado") return "Bloqueado";
  if (status === "em_andamento") return "Em execução";
  if (status === "risco") return "Atrasado / em risco";
  return "Liberado";
}

function planosDasOrdens(ordens: Ordem[], hoje = new Date()) {
  const ordensUnicas = new Map<string, Ordem>();
  for (const ordem of ordens) {
    const numero = String(ordem.osNumero ?? "").trim();
    const chave = /^\d+$/.test(numero)
      ? numero.replace(/^0+(?=\d)/, "")
      : numero.toLocaleUpperCase("pt-BR");
    if (chave && !ordensUnicas.has(chave)) ordensUnicas.set(chave, ordem);
  }

  return [...ordensUnicas.values()]
    .map(ordem => ({ ordem, plano: calcularPlanoOrdem(ordem, hoje) }))
    .filter(
      (item): item is { ordem: Ordem; plano: PCPOrderPlan } =>
        item.plano !== null
    );
}

function PCPOrdemTimelineDialog({
  ordem,
  plano,
  open,
  onOpenChange,
}: {
  ordem: Ordem | null;
  plano: PCPOrderPlan | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  if (!ordem || !plano) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <span>O.S. {ordem.osNumero}</span>
            <Badge
              className={
                plano.emRisco
                  ? "border-rose-200 bg-rose-50 text-rose-800"
                  : "border-emerald-200 bg-emerald-50 text-emerald-800"
              }
            >
              {plano.emRisco ? "Risco de atraso" : "Previsão dentro do prazo"}
            </Badge>
          </DialogTitle>
          <DialogDescription>{ordem.clienteNome}</DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Entrega prometida no MubiSys
            </p>
            <p className="mt-1 text-lg font-semibold text-slate-950">
              {formatarDataPcp(plano.dataEntregaOs)}
            </p>
            <p className="mt-1 text-[10px] text-slate-500">
              {plano.fonteDataEntrega === "mubisys"
                ? "Data cadastrada na O.S. do MubiSys"
                : "MubiSys sem data; usando o prazo interno do PCP"}
            </p>
          </div>
          <div className="rounded-xl border border-cyan-200 bg-cyan-50 p-3">
            <p className="text-xs font-medium uppercase tracking-wide text-cyan-800">
              Previsão de conclusão pelo PCP
            </p>
            <p className="mt-1 text-lg font-semibold text-cyan-950">
              {formatarDataPcp(plano.dataPrevistaEntrega)}
            </p>
          </div>
          <div
            className={`rounded-xl border p-3 ${plano.emRisco ? "border-rose-200 bg-rose-50" : "border-emerald-200 bg-emerald-50"}`}
          >
            <p className="text-xs font-medium uppercase tracking-wide text-slate-600">
              Folga prevista
            </p>
            <p className="mt-1 text-lg font-semibold text-slate-950">
              {plano.folgaDiasUteis > 0
                ? `${plano.folgaDiasUteis} dias úteis`
                : plano.folgaDiasUteis === 0
                  ? "Sem folga"
                  : `${Math.abs(plano.folgaDiasUteis)} dias úteis de atraso`}
            </p>
          </div>
        </div>

        <div className="rounded-xl border bg-white">
          <div className="flex items-center justify-between border-b px-4 py-3">
            <div>
              <h3 className="font-semibold text-slate-900">
                Etapas e metas internas
              </h3>
              <p className="text-xs text-slate-500">
                O cálculo reverso parte da data de entrega da O.S. no MubiSys.
              </p>
            </div>
            {plano.gargalo && (
              <Badge
                variant="outline"
                className="border-violet-200 bg-violet-50 text-violet-800"
              >
                Gargalo: {stageLabel.get(plano.gargalo)}
              </Badge>
            )}
          </div>
          <div className="divide-y">
            {plano.etapas.map((etapa, index) => (
              <div
                key={etapa.key}
                className="grid gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">
                    {index + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900">{etapa.label}</p>
                    {etapa.blockedBy.length > 0 && (
                      <p className="mt-0.5 text-xs text-slate-500">
                        Aguardando:{" "}
                        {etapa.blockedBy
                          .map(key => stageLabel.get(key))
                          .join(", ")}
                      </p>
                    )}
                    {etapa.conclusaoReal && (
                      <p className="mt-0.5 text-xs text-slate-500">
                        Concluída em {formatarDataPcp(etapa.conclusaoReal)}
                        {etapa.diasAtraso > 0
                          ? ` · ${etapa.diasAtraso} dias úteis após a meta`
                          : " · dentro da meta"}
                      </p>
                    )}
                  </div>
                </div>
                <div className="text-xs text-slate-600 sm:text-right">
                  <span className="block text-[10px] uppercase tracking-wide text-slate-400">
                    Meta interna
                  </span>
                  <span className="font-medium">
                    {formatarDataPcp(etapa.metaInterna)}
                  </span>
                </div>
                <div className="text-xs sm:text-right">
                  <span className="block text-[10px] uppercase tracking-wide text-slate-400">
                    Previsão atual
                  </span>
                  <span className="font-medium text-slate-800">
                    {formatarDataPcp(etapa.previsaoAtual)}
                  </span>
                  <Badge
                    className={`mt-1 block w-fit border ${statusColors[etapa.visualStatus]}`}
                  >
                    {labelStatus(etapa.visualStatus)}
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

type FiltroCalendario =
  | "todos"
  | "atrasados"
  | "risco"
  | "liberados"
  | "bloqueados"
  | "hoje";

interface ItemPrazoCalendario {
  ordem: Ordem;
  plano: PCPOrderPlan;
}

const filtrosCalendario: Array<{ value: FiltroCalendario; label: string }> = [
  { value: "todos", label: "Todos" },
  { value: "atrasados", label: "Atrasados" },
  { value: "risco", label: "Em risco" },
  { value: "liberados", label: "Liberados" },
  { value: "bloqueados", label: "Bloqueados" },
  { value: "hoje", label: "Vence hoje" },
];

function resumoFolgaPcp(diasUteis: number): string {
  if (diasUteis === 0) return "Sem folga";
  const dias = Math.abs(diasUteis);
  const quantidade = `${dias} ${dias === 1 ? "dia útil" : "dias úteis"}`;
  return diasUteis < 0 ? `Atraso PCP ${quantidade}` : `Folga ${quantidade}`;
}

function imprimirSecaoPcp(secao: "afazeres" | "prazos") {
  document.body.dataset.pcpPrint = secao;
  window.addEventListener(
    "afterprint",
    () => {
      delete document.body.dataset.pcpPrint;
    },
    { once: true }
  );
  window.print();
}

export function PCPCalendarioComparativo({
  ordens,
  atualizandoPrazos,
  onAtualizarPrazos,
  podeConcluir,
}: {
  ordens: Ordem[];
  atualizandoPrazos: boolean;
  onAtualizarPrazos: () => void;
  podeConcluir: boolean;
}) {
  const [filtro, setFiltro] = useState<FiltroCalendario>("todos");
  const [deslocamento, setDeslocamento] = useState(0);
  const [selecionado, setSelecionado] = useState<{
    ordem: Ordem;
    plano: PCPOrderPlan;
  } | null>(null);
  const utils = trpc.useUtils();
  const concluirOrdemMutation = trpc.pcp.concluirOrdem.useMutation({
    onSuccess: async ({ osNumero, jaConcluida }) => {
      toast.success(
        jaConcluida
          ? "A O.S. " + osNumero + " já estava concluída."
          : "O.S. " + osNumero + " concluída e removida dos quadros do PCP."
      );
      await utils.pcp.listar.invalidate();
    },
    onError: error =>
      toast.error(error.message || "Não foi possível concluir esta O.S."),
  });

  const hoje = normalizeBusinessDay(new Date(), 1);
  const hojeKey = toDateKey(hoje);
  const inicio = addBusinessDays(hoje, deslocamento * 5);
  const datas = Array.from({ length: 6 }, (_, index) =>
    addBusinessDays(inicio, index)
  );

  const planos = useMemo(
    () => planosDasOrdens(ordens, hoje),
    [ordens, hoje]
  );
  const semPrazoMubiSys = planos.filter(
    item => !item.ordem.dataEntregaMubiSys
  ).length;

  const itens = useMemo(
    () =>
      planos.filter(item => {
        const prazoKey = toDateKey(item.plano.dataEntregaOs);
        const atrasada = prazoKey < hojeKey;
        if (filtro === "atrasados" && !atrasada) return false;
        if (filtro === "hoje" && prazoKey !== hojeKey) return false;
        if (filtro === "risco" && !item.plano.emRisco) return false;
        if (
          filtro === "liberados" &&
          !item.plano.etapas.some(etapa => etapa.visualStatus === "liberado")
        )
          return false;
        if (
          filtro === "bloqueados" &&
          !item.plano.etapas.some(etapa => etapa.visualStatus === "bloqueado")
        )
          return false;
        return true;
      }),
    [planos, filtro, hojeKey]
  );

  const itensPorColuna = useMemo(() => {
    const agrupados = new Map<number, ItemPrazoCalendario[]>();
    for (const item of itens) {
      const prazoKey = toDateKey(item.plano.dataEntregaOs);
      let coluna = 0;
      if (prazoKey >= hojeKey) {
        const offset = businessDaysBetween(inicio, item.plano.dataEntregaOs);
        if (offset < 0 || offset > 5) continue;
        coluna = offset + 1;
      }
      agrupados.set(coluna, [...(agrupados.get(coluna) ?? []), item]);
    }
    for (const lista of agrupados.values()) {
      lista.sort(
        (a, b) =>
          a.plano.dataEntregaOs.getTime() - b.plano.dataEntregaOs.getTime() ||
          a.ordem.osNumero.localeCompare(b.ordem.osNumero, "pt-BR", {
            numeric: true,
          })
      );
    }
    return agrupados;
  }, [itens, inicio, hojeKey]);

  const totalNaJanela = [...itensPorColuna.values()].reduce(
    (total, lista) => total + lista.length,
    0
  );
  const itensParaImpressao = useMemo(
    () =>
      [...itensPorColuna.values()]
        .flat()
        .sort(
          (a, b) =>
            a.plano.dataEntregaOs.getTime() - b.plano.dataEntregaOs.getTime() ||
            a.ordem.osNumero.localeCompare(b.ordem.osNumero, "pt-BR", {
              numeric: true,
            })
        ),
    [itensPorColuna]
  );

  return (
    <div className="space-y-4">
      <Card className="overflow-hidden border-slate-200 bg-gradient-to-r from-slate-950 via-slate-900 to-cyan-950 text-white shadow-sm">
        <div className="flex flex-col gap-4 p-4 md:flex-row md:items-center md:justify-between md:p-5">
          <div className="flex items-start gap-3">
            <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-cyan-400/15 text-cyan-200 ring-1 ring-cyan-300/20">
              <CalendarDays size={20} />
            </div>
            <div>
              <h2 className="text-lg font-semibold">Gestão de Prazos</h2>
              <p className="mt-1 max-w-2xl text-sm text-slate-300">
                O.S. por prazo de saída. Atrasados e os próximos seis dias úteis.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200">
              {totalNaJanela} O.S. na visão
            </span>
            <div className="flex rounded-lg border border-white/15 bg-white/5 p-1">
              <Button
                variant="ghost"
                size="icon"
                className="size-8 text-white hover:bg-white/10 hover:text-white"
                aria-label="Período anterior"
                disabled={deslocamento <= 0}
                onClick={() =>
                  setDeslocamento(value => Math.max(0, value - 1))
                }
              >
                <ArrowLeft size={16} />
              </Button>
              <div className="min-w-32 px-2 py-1.5 text-center text-xs font-medium text-slate-100">
                {formatarDataPcp(datas[0])} — {formatarDataPcp(datas[5])}
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="size-8 text-white hover:bg-white/10 hover:text-white"
                aria-label="Próximo período"
                onClick={() => setDeslocamento(value => value + 1)}
              >
                <ArrowRight size={16} />
              </Button>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/10 bg-white/[0.035] px-4 py-2.5 text-xs text-slate-300 md:px-5">
          <span className="inline-flex items-center gap-2">
            <i className="size-2.5 rounded-full bg-rose-300" />
            Prazo vencido
          </span>
          <span className="inline-flex items-center gap-2">
            <i className="size-2.5 rounded-full bg-amber-300" />
            Previsão do PCP em risco
          </span>
          <span className="inline-flex items-center gap-2">
            <i className="size-2.5 rounded-full bg-cyan-300" />
            Prazo em dia
          </span>
          <span className="text-slate-400">
            Clique no cartão para ver as etapas da O.S.
          </span>
        </div>
      </Card>

      {semPrazoMubiSys > 0 && (
        <Card className="flex flex-col gap-3 border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 sm:flex-row sm:items-center sm:justify-between">
          <p>
            <strong>{semPrazoMubiSys} O.S. sem prazo no MubiSys.</strong>{" "}
            Exibindo o prazo interno do PCP.
          </p>
          <Button
            size="sm"
            variant="outline"
            disabled={atualizandoPrazos}
            onClick={onAtualizarPrazos}
            className="shrink-0 gap-2 border-amber-300 bg-white"
          >
            <RefreshCw
              size={14}
              className={atualizandoPrazos ? "animate-spin" : ""}
            />
            Atualizar pelo MubiSys
          </Button>
        </Card>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="flex flex-wrap gap-2"
          role="group"
          aria-label="Filtrar O.S. por prazo e situação"
        >
          {filtrosCalendario.map(item => (
            <Button
              key={item.value}
              size="sm"
              variant={filtro === item.value ? "default" : "outline"}
              className={
                filtro === item.value
                  ? "bg-slate-900 text-white hover:bg-slate-800"
                  : "bg-white"
              }
              onClick={() => setFiltro(item.value)}
            >
              {item.label}
            </Button>
          ))}
        </div>
        <Button
          id="pcp-prazos-controles"
          type="button"
          variant="outline"
          className="gap-2 bg-white"
          onClick={() => imprimirSecaoPcp("prazos")}
        >
          <Printer size={15} />
          Imprimir A4
        </Button>
      </div>

      <div id="pcp-prazos-impressao" className="hidden">
        <header className="mb-4">
          <h1 className="text-xl font-bold text-slate-950">
            Gestão de Prazos PCP
          </h1>
          <p className="mt-1 text-sm text-slate-700">
            Filtro {filtrosCalendario.find(item => item.value === filtro)?.label} ·{" "}
            {formatarDataPcp(datas[0])} a {formatarDataPcp(datas[5])} ·{" "}
            {itensParaImpressao.length} O.S.
          </p>
          <p className="mt-1 text-xs text-slate-500">
            O prazo de saída usa a data do MubiSys quando disponível e o prazo
            interno do PCP nos demais casos.
          </p>
        </header>
        <Table className="pcp-prazos-tabela">
          <TableHeader>
            <TableRow>
              <TableHead>O.S.</TableHead>
              <TableHead>Cliente</TableHead>
              <TableHead>Prazo de saída</TableHead>
              <TableHead>Previsão PCP</TableHead>
              <TableHead>Situação</TableHead>
              <TableHead>Etapa crítica</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {itensParaImpressao.map(item => (
              <TableRow key={item.ordem.id}>
                <TableCell className="font-semibold">
                  {item.ordem.osNumero}
                </TableCell>
                <TableCell>{item.ordem.clienteNome}</TableCell>
                <TableCell>
                  {formatarDataPcp(item.plano.dataEntregaOs)}
                </TableCell>
                <TableCell>
                  {formatarDataPcp(item.plano.dataPrevistaEntrega)}
                </TableCell>
                <TableCell>
                  {resumoFolgaPcp(item.plano.folgaDiasUteis)}
                </TableCell>
                <TableCell>
                  {item.plano.gargalo
                    ? stageLabel.get(item.plano.gargalo) ?? item.plano.gargalo
                    : "—"}
                </TableCell>
              </TableRow>
            ))}
            {itensParaImpressao.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="py-6 text-center">
                  Nenhuma O.S. corresponde a este filtro e período.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="min-w-[980px]">
          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50/90 text-xs font-semibold uppercase tracking-wide text-slate-500">
            {Array.from({ length: 7 }, (_, coluna) => {
              const pedidos = itensPorColuna.get(coluna) ?? [];
              const data = coluna === 0 ? null : datas[coluna - 1];
              const distancia = data ? businessDaysBetween(hoje, data) : null;
              const rotuloData =
                distancia === 0
                  ? "Hoje"
                  : distancia !== null && distancia > 0
                    ? "+" + distancia + " dia" + (distancia > 1 ? "s" : "")
                    : distancia !== null
                      ? "−" + Math.abs(distancia) + " dia" + (distancia < -1 ? "s" : "")
                      : "Atrasados";
              return (
                <div
                  key={coluna}
                  className={[
                    "border-r border-slate-200 px-3 py-3 last:border-r-0",
                    coluna === 0 ? "text-rose-700" : "",
                    distancia === 0 ? "bg-cyan-50/70 text-cyan-900" : "",
                  ].join(" ")}
                >
                  <span className="block">
                    {coluna === 0
                      ? "Atrasados"
                      : rotuloData}
                    <span className="ml-2 rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                      {pedidos.length}
                    </span>
                  </span>
                  {data && (
                    <span className="mt-1 block text-[10px] font-medium normal-case text-slate-400">
                      {formatarDataPcp(data)}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          <div className="grid min-h-[360px] grid-cols-7">
            {Array.from({ length: 7 }, (_, coluna) => {
              const pedidos = itensPorColuna.get(coluna) ?? [];
              return (
                <div
                  key={coluna}
                  className={[
                    "min-w-0 border-r border-slate-100 p-2 last:border-r-0",
                    coluna === 0 ? "bg-rose-50/40" : "",
                    coluna > 0 && toDateKey(datas[coluna - 1]) === hojeKey
                      ? "bg-cyan-50/[0.32]"
                      : "",
                  ].join(" ")}
                >
                  <div className="space-y-2">
                    {pedidos.map(item => {
                      const prazoKey = toDateKey(item.plano.dataEntregaOs);
                      const atrasada = prazoKey < hojeKey;
                      const corCartao = atrasada
                        ? "border-l-rose-500 bg-rose-50"
                        : item.plano.emRisco
                          ? "border-l-amber-500 bg-amber-50"
                          : "border-l-cyan-500 bg-white";
                      const situacaoPrevisao = resumoFolgaPcp(
                        item.plano.folgaDiasUteis
                      );
                      const corSituacaoPrevisao =
                        item.plano.folgaDiasUteis < 0
                          ? "border-amber-300 bg-white/70 text-amber-800"
                          : "border-emerald-200 bg-white/70 text-emerald-800";
                      return (
                        <div key={item.ordem.osNumero} className="group relative">
                          <button
                            type="button"
                            onClick={() =>
                              setSelecionado({
                                ordem: item.ordem,
                                plano: item.plano,
                              })
                            }
                            aria-label={`Abrir O.S. ${item.ordem.osNumero}, prazo ${formatarDataPcp(item.plano.dataEntregaOs)}, previsão PCP ${formatarDataPcp(item.plano.dataPrevistaEntrega)}`}
                            className={[
                              "block w-full rounded-xl border border-slate-200 border-l-4 px-3 py-3 pr-8 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500",
                              corCartao,
                            ].join(" ")}
                          >
                            <div className="flex items-start justify-between gap-1.5">
                              <span className="block text-sm font-bold text-slate-950">
                                O.S. {item.ordem.osNumero}
                              </span>
                              <Badge
                                variant="outline"
                                className={`shrink-0 px-1.5 py-0 text-[9px] ${corSituacaoPrevisao}`}
                              >
                                {situacaoPrevisao}
                              </Badge>
                            </div>
                            <span className="mt-1 block line-clamp-2 min-h-8 text-xs font-medium text-slate-700">
                              {item.ordem.clienteNome}
                            </span>
                            <div className="mt-2 grid grid-cols-2 gap-2 border-t border-slate-200/70 pt-2 text-[10px]">
                              <div>
                                <span className="block text-slate-500">Prazo</span>
                                <span className="font-bold text-slate-900">
                                  {formatarDataPcp(item.plano.dataEntregaOs)}
                                </span>
                              </div>
                              <div>
                                <span className="block text-slate-500">
                                  Prev. PCP
                                </span>
                                <span className="font-semibold text-slate-700">
                                  {formatarDataPcp(item.plano.dataPrevistaEntrega)}
                                </span>
                              </div>
                            </div>
                            {item.plano.gargalo && (
                              <span className="mt-2 block border-t border-slate-200/70 pt-1.5 text-[9px] text-slate-600">
                                Etapa crítica: {stageLabel.get(item.plano.gargalo) ?? item.plano.gargalo}
                              </span>
                            )}
                          </button>
                          {podeConcluir && (
                            <button
                              type="button"
                              title={"Concluir O.S. " + item.ordem.osNumero}
                              aria-label={"Concluir O.S. " + item.ordem.osNumero}
                              disabled={concluirOrdemMutation.isPending}
                              onClick={() => {
                                const confirmou = window.confirm(
                                  "Concluir a O.S. " +
                                    item.ordem.osNumero +
                                    " e removê-la dos quadros do PCP?"
                                );
                                if (confirmou) {
                                  concluirOrdemMutation.mutate({
                                    ordemId: item.ordem.id,
                                  });
                                }
                              }}
                              className="absolute right-1.5 top-1.5 z-10 grid size-5 place-items-center rounded text-slate-400 opacity-60 transition hover:bg-rose-100 hover:text-rose-700 hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 disabled:cursor-wait disabled:opacity-30"
                            >
                              <Trash2 size={11} />
                            </button>
                          )}
                        </div>
                      );
                    })}
                    {pedidos.length === 0 && (
                      <p className="rounded-lg border border-dashed border-slate-200 px-2 py-4 text-center text-[10px] text-slate-400">
                        Nenhuma O.S. com esse prazo
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <p className="text-xs text-slate-500">
        Cada O.S. aparece uma vez por prazo. Abra o cartão para ver as etapas.
      </p>
      {selecionado && (
        <PCPOrdemTimelineDialog
          ordem={selecionado.ordem}
          plano={selecionado.plano}
          open={!!selecionado}
          onOpenChange={open => !open && setSelecionado(null)}
        />
      )}
    </div>
  );
}
export function PCPOperadorView({
  ordens,
  busy,
  podeDespachar,
  onStatusChange,
}: {
  ordens: Ordem[];
  busy: boolean;
  podeDespachar: boolean;
  onStatusChange: (
    ordem: Ordem,
    setor: PCPStageKey,
    status: PCPStatusSetor
  ) => Promise<void>;
}) {
  const [setorSelecionado, setSetorSelecionado] =
    useState<PCPStageKey>("projeto");
  const [dataListaSelecionada, setDataListaSelecionada] = useState(() =>
    toDateKeyPcpTimestamp(new Date())
  );
  const [selecionado, setSelecionado] = useState<{
    ordem: Ordem;
    plano: PCPOrderPlan;
  } | null>(null);
  const itens = useMemo(
    () =>
      planosDasOrdens(ordens)
        .flatMap(({ ordem, plano }) => {
          const etapa = plano.etapas.find(
            candidate => candidate.key === setorSelecionado
          );
          return etapa ? [{ ordem, plano, etapa }] : [];
        })
        .sort((a, b) => a.plano.folgaDiasUteis - b.plano.folgaDiasUteis),
    [ordens, setorSelecionado]
  );
  const liberados = itens.filter(
    ({ etapa, ordem }) =>
      etapa.blockedBy.length === 0 &&
      !(setorSelecionado === "expedicao" && !ordem.dataFaturamento) &&
      etapa.status !== "concluido"
  );
  const bloqueados = itens.filter(
    ({ etapa, ordem }) =>
      etapa.blockedBy.length > 0 ||
      (setorSelecionado === "expedicao" && !ordem.dataFaturamento)
  );
  const tarefasDoDia = useMemo(
    () => {
      const etapaPorOrdem = new Map(
        itens.map(item => [item.ordem.id, item.etapa])
      );
      return listarAfazeresDoSetor(
        ordens,
        setorSelecionado,
        dataListaSelecionada
      ).map(item => ({
        ...item,
        etapaPrevista: etapaPorOrdem.get(item.ordem.id) ?? null,
      }));
    },
    [itens, ordens, setorSelecionado, dataListaSelecionada]
  );

  const statusDaTarefa = (item: (typeof tarefasDoDia)[number]) => {
    if (setorSelecionado === "expedicao" && !item.ordem.dataFaturamento)
      return "Aguardando NF";
    if (item.etapaPrevista?.blockedBy.length) {
      return `Aguardando ${item.etapaPrevista.blockedBy
        .map(key => stageLabel.get(key))
        .join(", ")}`;
    }
    if (item.setor.status === "em_andamento") return "Em andamento";
    if (item.setor.status === "atrasado") return "Atrasado";
    if (item.setor.status === "bloqueado") return "Bloqueado";
    return "Liberado";
  };

  const renderCard = (item: (typeof itens)[number], bloqueado: boolean) => {
    const { ordem, plano, etapa } = item;
    const eExpedicao = setorSelecionado === "expedicao";
    const canStart = !bloqueado && etapa.status === "nao_iniciado";
    const canComplete =
      !bloqueado &&
      ["em_andamento", "atrasado"].includes(etapa.status) &&
      (!eExpedicao || (podeDespachar && !!ordem.dataFaturamento));
    return (
      <Card
        key={`${ordem.id}:${etapa.key}`}
        className={`p-4 transition ${bloqueado ? "border-slate-200 bg-slate-50/80" : "border-cyan-100 bg-white hover:border-cyan-300 hover:shadow-md"}`}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            onClick={() => setSelecionado({ ordem, plano })}
            className="min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-base font-bold text-slate-950">
                O.S. {ordem.osNumero}
              </span>
              <Badge className={`border ${statusColors[etapa.visualStatus]}`}>
                {bloqueado ? "Aguardando" : labelStatus(etapa.visualStatus)}
              </Badge>
              {plano.emRisco && (
                <Badge className="border-rose-200 bg-rose-50 text-rose-800">
                  Entrega em risco
                </Badge>
              )}
            </div>
            <p className="mt-1 truncate text-sm text-slate-600">
              {ordem.clienteNome}
            </p>
            {ordem.setores.find(setor => setor.setorNome === etapa.key)?.colaboradorNome && (
              <p className="mt-1 text-xs font-medium text-cyan-800">
                Responsável: {ordem.setores.find(setor => setor.setorNome === etapa.key)?.colaboradorNome}
              </p>
            )}
            <p className="mt-1 text-xs text-slate-500">
              Meta interna {formatarDataPcp(etapa.metaInterna)} · O.S.{" "}
              {formatarDataPcp(plano.dataEntregaOs)} · folga{" "}
              {plano.folgaDiasUteis}d
            </p>
            {bloqueado && (
              <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-slate-600">
                <LockKeyhole size={13} />
                {setorSelecionado === "expedicao" && !ordem.dataFaturamento
                  ? "Aguardando emissão da NF"
                  : `Aguardando: ${etapa.blockedBy.map(key => stageLabel.get(key)).join(", ")}`}
              </p>
            )}
          </button>
          <div className="flex shrink-0 gap-2">
            {canStart && (
              <Button
                size="sm"
                className="gap-2 bg-cyan-700 hover:bg-cyan-800"
                disabled={busy}
                onClick={() =>
                  void onStatusChange(ordem, setorSelecionado, "em_andamento")
                }
              >
                <Play size={14} />
                Iniciar
              </Button>
            )}
            {canComplete && (
              <Button
                size="sm"
                className="gap-2 bg-emerald-700 hover:bg-emerald-800"
                disabled={busy}
                onClick={() =>
                  void onStatusChange(ordem, setorSelecionado, "concluido")
                }
              >
                <CheckCircle2 size={14} />
                Concluir etapa
              </Button>
            )}
            {eExpedicao &&
              !bloqueado &&
              !podeDespachar &&
              etapa.status !== "concluido" && (
                <Badge
                  variant="outline"
                  className="border-slate-300 text-slate-500"
                >
                  Somente admin
                </Badge>
              )}
            {etapa.status === "concluido" && (
              <Badge className="border-emerald-200 bg-emerald-50 text-emerald-800">
                <CheckCircle2 className="mr-1" size={13} />
                Concluída
              </Badge>
            )}
          </div>
        </div>
      </Card>
    );
  };

  return (
    <div className="space-y-5">
      <Card className="flex flex-col gap-3 border-slate-200 bg-gradient-to-r from-cyan-50 via-white to-violet-50 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-semibold text-slate-900">O que fazer agora</h2>
          <p className="mt-1 text-sm text-slate-600">
            Escolha seu setor. O quadro separa etapas liberadas das que ainda
            dependem de outro setor.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label
            htmlFor="pcp-operador-setor"
            className="text-xs font-medium text-slate-500"
          >
            Setor
          </label>
          <Select
            value={setorSelecionado}
            onValueChange={value => setSetorSelecionado(value as PCPStageKey)}
          >
            <SelectTrigger id="pcp-operador-setor" className="w-56 bg-white">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PCP_STAGES.map(stage => (
                <SelectItem key={stage.key} value={stage.key}>
                  {stage.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </Card>

      <Card
        id="pcp-afazeres-impressao"
        className="space-y-4 border-slate-200 bg-white p-4"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Lista diária de afazeres
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              {stageLabel.get(setorSelecionado)} · {formatarDataPcp(dataListaSelecionada)} ·{" "}
              {tarefasDoDia.length} O.S. programada
              {tarefasDoDia.length === 1 ? "" : "s"}
            </p>
          </div>
          <div
            id="pcp-afazeres-controles"
            className="flex flex-col gap-2 sm:flex-row sm:items-end"
          >
            <label
              htmlFor="pcp-afazeres-data"
              className="grid gap-1 text-xs font-medium text-slate-600"
            >
              Data da lista
              <Input
                id="pcp-afazeres-data"
                type="date"
                value={dataListaSelecionada}
                onChange={event => setDataListaSelecionada(event.target.value)}
                className="w-full sm:w-44"
              />
            </label>
            <Button
              type="button"
              variant="outline"
              className="min-h-10 gap-2"
              disabled={!dataListaSelecionada}
              onClick={() => imprimirSecaoPcp("afazeres")}
            >
              <Printer size={16} />
              Imprimir lista
            </Button>
          </div>
        </div>

        {tarefasDoDia.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500">
            Nenhuma O.S. está programada para este setor nesta data.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table className="pcp-afazeres-tabela min-w-[840px]">
              <TableHeader>
                <TableRow>
                  <TableHead className="pcp-afazeres-check-col w-12">Feito</TableHead>
                  <TableHead className="w-28">O.S.</TableHead>
                  <TableHead>Cliente e pedido</TableHead>
                  <TableHead className="w-44">Responsável</TableHead>
                  <TableHead className="w-40">Programação</TableHead>
                  <TableHead className="w-44">Situação</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {tarefasDoDia.map(item => (
                  <TableRow key={`${item.ordem.id}:${item.setor.id}`}>
                    <TableCell className="pcp-afazeres-check-col">
                      <span
                        aria-hidden="true"
                        className="pcp-afazeres-caixa inline-block size-4 rounded-sm border border-slate-500"
                      />
                      <span className="sr-only">Marcar como feito</span>
                    </TableCell>
                    <TableCell className="font-semibold text-slate-900">
                      {item.ordem.osNumero}
                    </TableCell>
                    <TableCell>
                      <span className="block font-medium text-slate-800">
                        {item.ordem.clienteNome}
                      </span>
                      <span className="mt-0.5 block max-w-xl text-xs text-slate-500">
                        {item.ordem.descricaoPedido || "Descrição não informada"}
                      </span>
                    </TableCell>
                    <TableCell className="text-sm text-slate-700">
                      {item.setor.colaboradorNome ?? "Não atribuído"}
                    </TableCell>
                    <TableCell className="text-sm text-slate-700">
                      {setorSelecionado === "expedicao"
                        ? formatarDataPcp(item.setor.dataFimPrevista)
                        : `${formatarDataPcp(item.setor.dataInicio)} a ${formatarDataPcp(item.setor.dataFimPrevista)}`}
                    </TableCell>
                    <TableCell className="text-sm text-slate-700">
                      {statusDaTarefa(item)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>

      <div className="grid gap-5 xl:grid-cols-2">
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 font-semibold text-emerald-800">
              <CheckCircle2 size={17} />
              Liberados
            </h3>
            <Badge className="border-emerald-200 bg-emerald-50 text-emerald-800">
              {liberados.length}
            </Badge>
          </div>
          {liberados.length ? (
            liberados.map(item => renderCard(item, false))
          ) : (
            <Card className="grid min-h-32 place-items-center border-dashed p-6 text-center text-sm text-slate-500">
              Nenhuma O.S. liberada neste setor agora.
            </Card>
          )}
        </section>
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 font-semibold text-slate-600">
              <LockKeyhole size={17} />
              Aguardando setor anterior
            </h3>
            <Badge
              variant="outline"
              className="border-slate-300 text-slate-600"
            >
              {bloqueados.length}
            </Badge>
          </div>
          {bloqueados.length ? (
            bloqueados.map(item => renderCard(item, true))
          ) : (
            <Card className="grid min-h-32 place-items-center border-dashed p-6 text-center text-sm text-slate-500">
              Nenhuma etapa bloqueada neste setor.
            </Card>
          )}
        </section>
      </div>

      {selecionado && (
        <PCPOrdemTimelineDialog
          ordem={selecionado.ordem}
          plano={selecionado.plano}
          open={!!selecionado}
          onOpenChange={open => !open && setSelecionado(null)}
        />
      )}
    </div>
  );
}

type PeriodoGestor = "hoje" | "7dias" | "30dias" | "mes";

function downloadCsv(rows: string[][], filename: string) {
  const csv = rows
    .map(row => row.map(cell => `"${cell.replace(/"/g, '""')}"`).join(";"))
    .join("\r\n");
  const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function PCPGestorAtrasosView({ ordens }: { ordens: Ordem[] }) {
  const [periodo, setPeriodo] = useState<PeriodoGestor>("7dias");
  const hojeKey = toDateKeyPcpTimestamp(new Date());
  const hojeCalendario = dateFromKey(hojeKey);
  const hoje = normalizeBusinessDay(hojeCalendario, 1);
  const inicio = inicioPeriodo(periodo, hojeCalendario);
  const ordensDespachadasQuery = trpc.pcp.listarDespachadas.useQuery({
    dataInicial: toDateKey(inicio),
    dataFinal: hojeKey,
  });
  const ordensDespachadas = (ordensDespachadasQuery.data ??
    []) as OrdemDespachada[];
  const entregasComPrazo = ordensDespachadas.filter(
    ordem => ordem.dataEntregaMubiSys && ordem.diasUteisAtrasoEntrega !== null
  );
  const entregasAtrasadas = entregasComPrazo.filter(
    ordem => (ordem.diasUteisAtrasoEntrega ?? 0) > 0
  );
  const entregasNoPrazo = entregasComPrazo.filter(
    ordem => ordem.diasUteisAtrasoEntrega === 0
  );
  const mediaAtrasoEntrega = entregasAtrasadas.length
    ? entregasAtrasadas.reduce(
        (total, ordem) => total + (ordem.diasUteisAtrasoEntrega ?? 0),
        0
      ) / entregasAtrasadas.length
    : 0;
  const planos = useMemo(() => planosDasOrdens(ordens, hoje), [ordens, hoje]);
  const conclusoes = useMemo(
    () =>
      planos.flatMap(({ ordem, plano }) =>
        plano.etapas
          .filter(etapa => etapa.conclusaoReal)
          .map(etapa => ({
            ordem,
            plano,
            etapa,
            conclusao: etapa.conclusaoReal!,
          }))
          .filter(
            ({ conclusao }) =>
              toDateKey(conclusao) >= toDateKey(inicio) &&
              toDateKey(conclusao) <= toDateKey(hoje)
          )
      ),
    [planos, inicio, hoje]
  );
  const conclusoesAtrasadas = conclusoes.filter(
    ({ etapa }) => etapa.diasAtraso > 0
  );
  const etapasAbertasAtrasadas = planos.flatMap(({ plano }) =>
    plano.etapas.filter(
      etapa => etapa.status !== "concluido" && etapa.metaInterna < hoje
    )
  );
  const ordensEmRisco = planos.filter(({ plano }) => plano.emRisco).length;
  const noPrazo = conclusoes.filter(
    ({ etapa }) => etapa.diasAtraso === 0
  ).length;
  const pctNoPrazo = conclusoes.length
    ? Math.round((noPrazo / conclusoes.length) * 100)
    : null;

  const ranking = PCP_STAGES.map(stage => {
    const concluidoNoPeriodo = conclusoes.filter(
      ({ etapa }) => etapa.key === stage.key
    );
    const atrasados = concluidoNoPeriodo.filter(
      ({ etapa }) => etapa.diasAtraso > 0
    );
    const depCount = planos.reduce(
      (total, { plano }) =>
        total +
        plano.etapas.filter(etapa => etapa.blockedBy.includes(stage.key))
          .length,
      0
    );
    const totalNoPrazo = concluidoNoPeriodo.length - atrasados.length;
    const mediaAtraso = atrasados.length
      ? atrasados.reduce((total, item) => total + item.etapa.diasAtraso, 0) /
        atrasados.length
      : 0;
    return {
      stage,
      abertosAtrasados: etapasAbertasAtrasadas.filter(
        etapa => etapa.key === stage.key
      ).length,
      atrasados: atrasados.length,
      mediaAtraso,
      pctNoPrazo: concluidoNoPeriodo.length
        ? Math.round((totalNoPrazo / concluidoNoPeriodo.length) * 100)
        : null,
      bloqueios: depCount,
    };
  });

  const exportarLog = () => {
    const rows = [
      [
        "os_id",
        "os_numero",
        "setor",
        "data_limite",
        "data_conclusao_real",
        "dias_uteis_atraso",
        "motivo",
      ],
      ...conclusoesAtrasadas.map(({ ordem, etapa, conclusao }) => [
        String(ordem.id),
        ordem.osNumero,
        etapa.label,
        toDateKey(etapa.metaInterna),
        toDateKey(conclusao),
        String(etapa.diasAtraso),
        "",
      ]),
    ];
    downloadCsv(
      rows,
      `pcp-atrasos-${toDateKey(inicio)}-${toDateKey(hoje)}.csv`
    );
    toast.success("Log de conclusões atrasadas exportado.");
  };

  const exportarEntregas = () => {
    const rows = [
      [
        "os_id",
        "os_numero",
        "cliente",
        "entrega_mubisys",
        "conclusao_nf",
        "dias_uteis_atraso",
        "resultado",
      ],
      ...ordensDespachadas.map(ordem => [
        String(ordem.id),
        ordem.osNumero,
        ordem.clienteNome,
        toDateKey(ordem.dataEntregaMubiSys),
        toDateKey(ordem.dataConclusaoPcp),
        ordem.diasUteisAtrasoEntrega === null
          ? ""
          : String(ordem.diasUteisAtrasoEntrega),
        !ordem.dataEntregaMubiSys
          ? "sem data MubiSys"
          : ordem.diasUteisAtrasoEntrega === null
              ? "sem cálculo"
              : ordem.diasUteisAtrasoEntrega > 0
                ? "atrasado"
                : "no prazo",
      ]),
    ];
    downloadCsv(rows, `pcp-entregas-${toDateKey(inicio)}-${hojeKey}.csv`);
    toast.success("Comparativo de entregas exportado.");
  };

  return (
    <div className="space-y-5">
      <Card className="flex flex-col gap-3 border-slate-200 bg-gradient-to-r from-violet-950 via-indigo-950 to-slate-950 p-4 text-white sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="grid size-10 place-items-center rounded-xl bg-fuchsia-400/15 text-fuchsia-200">
            <BarChart3 size={20} />
          </div>
          <div>
            <h2 className="font-semibold">Gestor de Atrasos</h2>
            <p className="mt-1 text-sm text-indigo-200">
              Acompanhe prazos, gargalos e etapas concluídas no período.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={periodo}
            onValueChange={value => setPeriodo(value as PeriodoGestor)}
          >
            <SelectTrigger className="w-40 border-white/15 bg-white/10 text-white">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="hoje">Hoje</SelectItem>
              <SelectItem value="7dias">7 dias</SelectItem>
              <SelectItem value="30dias">30 dias</SelectItem>
              <SelectItem value="mes">Mês atual</SelectItem>
            </SelectContent>
          </Select>
          <Button
            variant="secondary"
            size="sm"
            className="gap-2"
            onClick={exportarLog}
          >
            <Download size={14} />
            Exportar log
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className="gap-2"
            onClick={exportarEntregas}
          >
            <Download size={14} />
            Exportar entregas
          </Button>
        </div>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="border-rose-200 bg-gradient-to-br from-rose-50 to-white p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-rose-700">
              Etapas atrasadas em aberto
            </span>
            <ShieldAlert className="text-rose-400" size={18} />
          </div>
          <p className="mt-3 text-3xl font-bold text-rose-950">
            {etapasAbertasAtrasadas.length}
          </p>
          <p className="mt-1 text-xs text-rose-700">
            Meta interna vencida e etapa não concluída
          </p>
        </Card>
        <Card className="border-amber-200 bg-gradient-to-br from-amber-50 to-white p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-amber-800">
              O.S. com previsão de atraso
            </span>
            <AlertTriangle className="text-amber-500" size={18} />
          </div>
          <p className="mt-3 text-3xl font-bold text-amber-950">
            {ordensEmRisco}
          </p>
          <p className="mt-1 text-xs text-amber-800">
            Projeção ultrapassa o prazo final do PCP
          </p>
        </Card>
        <Card className="border-violet-200 bg-gradient-to-br from-violet-50 to-white p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-violet-800">
              Concluídas com atraso
            </span>
            <Clock3 className="text-violet-400" size={18} />
          </div>
          <p className="mt-3 text-3xl font-bold text-violet-950">
            {conclusoesAtrasadas.length}
          </p>
          <p className="mt-1 text-xs text-violet-700">No período selecionado</p>
        </Card>
        <Card className="border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
              Concluídas no prazo
            </span>
            <TrendingUp className="text-emerald-500" size={18} />
          </div>
          <p className="mt-3 text-3xl font-bold text-emerald-950">
            {pctNoPrazo === null ? "—" : `${pctNoPrazo}%`}
          </p>
          <p className="mt-1 text-xs text-emerald-700">
            {conclusoes.length} etapas concluídas no período
          </p>
        </Card>
      </div>

      <Card className="overflow-hidden border-cyan-200">
        <div className="border-b bg-cyan-50/70 px-4 py-3">
          <h3 className="font-semibold text-cyan-950">
            Entregas concluídas comparadas ao prazo do MubiSys
          </h3>
          <p className="text-xs text-cyan-800">
            O atraso é contado em dias úteis entre a data prometida e a
            emissão da nota fiscal.
          </p>
        </div>
        <div className="grid gap-3 border-b p-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl border bg-white p-3">
            <p className="text-xs font-medium text-slate-500">
              O.S. finalizadas
            </p>
            <p className="mt-1 text-2xl font-bold text-slate-950">
              {ordensDespachadasQuery.isLoading
                ? "…"
                : ordensDespachadas.length}
            </p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
            <p className="text-xs font-medium text-emerald-800">
              No prazo MubiSys
            </p>
            <p className="mt-1 text-2xl font-bold text-emerald-950">
              {entregasNoPrazo.length}
            </p>
          </div>
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3">
            <p className="text-xs font-medium text-rose-800">Atrasadas</p>
            <p className="mt-1 text-2xl font-bold text-rose-950">
              {entregasAtrasadas.length}
            </p>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
            <p className="text-xs font-medium text-amber-900">
              Média de atraso
            </p>
            <p className="mt-1 text-2xl font-bold text-amber-950">
              {mediaAtrasoEntrega
                ? `${mediaAtrasoEntrega.toFixed(1)} dias úteis`
                : "—"}
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>O.S.</TableHead>
                <TableHead>Entrega MubiSys</TableHead>
                <TableHead>Conclusão (NF)</TableHead>
                <TableHead>Resultado</TableHead>
                <TableHead className="text-right">Atraso útil</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {ordensDespachadas.map(ordem => {
                const atraso = ordem.diasUteisAtrasoEntrega;
                return (
                  <TableRow key={ordem.id}>
                    <TableCell>
                      <span className="font-semibold">{ordem.osNumero}</span>
                      <span className="ml-2 text-xs text-slate-500">
                        {ordem.clienteNome}
                      </span>
                    </TableCell>
                    <TableCell>
                      {formatarDataPcp(ordem.dataEntregaMubiSys)}
                    </TableCell>
                    <TableCell>
                      {formatarDataPcp(ordem.dataConclusaoPcp)}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={
                          !ordem.dataEntregaMubiSys || atraso === null
                            ? "border-slate-200 bg-slate-50 text-slate-600"
                            : atraso > 0
                              ? "border-rose-200 bg-rose-50 text-rose-800"
                              : "border-emerald-200 bg-emerald-50 text-emerald-800"
                        }
                      >
                        {!ordem.dataEntregaMubiSys
                          ? "Sem data MubiSys"
                          : atraso === null
                              ? "Sem cálculo"
                              : atraso > 0
                                ? "Atrasada"
                                : "No prazo"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-semibold">
                      {atraso === null ? "—" : `${atraso} dias`}
                    </TableCell>
                  </TableRow>
                );
              })}
              {!ordensDespachadas.length && (
                <TableRow>
                  <TableCell
                    colSpan={5}
                    className="h-20 text-center text-sm text-slate-500"
                  >
                    {ordensDespachadasQuery.isLoading
                      ? "Carregando O.S. finalizadas…"
                      : "Nenhuma O.S. finalizada neste período."}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </Card>

      <Card className="overflow-hidden border-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
          <div>
            <h3 className="font-semibold text-slate-900">Ranking por setor</h3>
            <p className="text-xs text-slate-500">
              Atrasos e bloqueios das O.S. atualmente carregadas no PCP.
            </p>
          </div>
          <Badge
            variant="outline"
            className="border-cyan-200 bg-cyan-50 text-cyan-800"
          >
            {formatarDataPcp(inicio)} — {formatarDataPcp(hoje)}
          </Badge>
        </div>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Setor</TableHead>
                <TableHead className="text-right">Abertas atrasadas</TableHead>
                <TableHead className="text-right">
                  Concluídas com atraso
                </TableHead>
                <TableHead className="text-right">Média de atraso</TableHead>
                <TableHead className="text-right">% no prazo</TableHead>
                <TableHead className="text-right">Bloqueios causados</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {ranking.map(row => (
                <TableRow key={row.stage.key}>
                  <TableCell className="font-medium text-slate-800">
                    {row.stage.label}
                  </TableCell>
                  <TableCell className="text-right">
                    <Badge
                      variant="outline"
                      className={
                        row.abertosAtrasados
                          ? "border-rose-200 bg-rose-50 text-rose-800"
                          : "border-slate-200 text-slate-500"
                      }
                    >
                      {row.abertosAtrasados}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">{row.atrasados}</TableCell>
                  <TableCell className="text-right">
                    {row.mediaAtraso
                      ? `${row.mediaAtraso.toFixed(1)} dias úteis`
                      : "—"}
                  </TableCell>
                  <TableCell className="text-right">
                    {row.pctNoPrazo === null ? "—" : `${row.pctNoPrazo}%`}
                  </TableCell>
                  <TableCell className="text-right">{row.bloqueios}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Card>

      <Card className="overflow-hidden border-slate-200">
        <div className="flex flex-col gap-2 border-b px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-semibold text-slate-900">
              Conclusões atrasadas
            </h3>
            <p className="text-xs text-slate-500">
              Linhas prontas para auditoria e exportação CSV.
            </p>
          </div>
          <Badge className="border-rose-200 bg-rose-50 text-rose-800">
            {conclusoesAtrasadas.length} registros
          </Badge>
        </div>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>O.S.</TableHead>
                <TableHead>Setor</TableHead>
                <TableHead>Meta interna</TableHead>
                <TableHead>Conclusão real</TableHead>
                <TableHead className="text-right">Atraso útil</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {conclusoesAtrasadas.map(({ ordem, etapa, conclusao }) => (
                <TableRow key={`${ordem.id}:${etapa.key}`}>
                  <TableCell className="font-semibold">
                    {ordem.osNumero}
                    <span className="ml-2 text-xs font-normal text-slate-500">
                      {ordem.clienteNome}
                    </span>
                  </TableCell>
                  <TableCell>{etapa.label}</TableCell>
                  <TableCell>{formatarDataPcp(etapa.metaInterna)}</TableCell>
                  <TableCell>{formatarDataPcp(conclusao)}</TableCell>
                  <TableCell className="text-right font-semibold text-rose-700">
                    {etapa.diasAtraso} dias
                  </TableCell>
                </TableRow>
              ))}
              {conclusoesAtrasadas.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={5}
                    className="h-24 text-center text-sm text-slate-500"
                  >
                    Nenhuma conclusão atrasada encontrada neste período.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
        <p className="border-t bg-slate-50 px-4 py-2.5 text-xs text-slate-500">
          O motivo é opcional e não está disponível no endpoint atual do PCP; a
          exportação deixa esse campo vazio. O histórico mostra as conclusões
          presentes nas O.S. carregadas.
        </p>
      </Card>
    </div>
  );
}
