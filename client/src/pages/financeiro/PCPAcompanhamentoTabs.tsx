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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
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
  normalizeBusinessDay,
  PCP_STAGES,
  toDateKey,
  toDateKeyPcpTimestamp,
  type PCPOrderPlan,
  type PCPStageKey,
  type PCPStatusSetor,
} from "./pcp-acompanhamento-model";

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
  return ordens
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
  "todos" | "atrasados" | "risco" | "liberados" | "bloqueados" | "hoje";
type Comparacao = "atual" | "reverso";

interface ItemCalendario {
  ordem: Ordem;
  plano: PCPOrderPlan;
  etapa: PCPOrderPlan["etapas"][number];
  tipo: Comparacao;
  data: Date;
}

const filtrosCalendario: Array<{ value: FiltroCalendario; label: string }> = [
  { value: "todos", label: "Todos" },
  { value: "atrasados", label: "Atrasados" },
  { value: "risco", label: "Em risco" },
  { value: "liberados", label: "Liberados" },
  { value: "bloqueados", label: "Bloqueados" },
  { value: "hoje", label: "Vencendo hoje" },
];

function bucketFor(date: Date, base: Date): number {
  const offset = businessDaysBetween(base, date);
  if (offset < 0) return 0;
  if (offset > 5) return -1;
  return offset + 1;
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
  const [limiteOsDia, setLimiteOsDia] = useState(0);
  const [selecionado, setSelecionado] = useState<{
    ordem: Ordem;
    plano: PCPOrderPlan;
  } | null>(null);
  const utils = trpc.useUtils();
  const concluirOrdemMutation = trpc.pcp.concluirOrdem.useMutation({
    onSuccess: async ({ osNumero, jaConcluida }) => {
      toast.success(
        jaConcluida
          ? `A O.S. ${osNumero} já estava concluída.`
          : `O.S. ${osNumero} concluída e removida dos quadros do PCP.`
      );
      await utils.pcp.listar.invalidate();
    },
    onError: error =>
      toast.error(error.message || "Não foi possível concluir esta O.S."),
  });
  const hoje = normalizeBusinessDay(new Date(), 1);
  const inicio = addBusinessDays(hoje, deslocamento * 5);
  const datas = Array.from({ length: 6 }, (_, index) =>
    addBusinessDays(inicio, index)
  );
  const semPrazoMubiSys = ordens.filter(
    ordem => !ordem.dataEntregaMubiSys
  ).length;
  const itens = useMemo(() => {
    const resultado: ItemCalendario[] = [];
    for (const { ordem, plano } of planosDasOrdens(ordens, hoje)) {
      for (const etapa of plano.etapas) {
        const atual = ordem.setores.find(
          setor => setor.setorNome === etapa.key
        );
        if (atual)
          resultado.push({
            ordem,
            plano,
            etapa,
            tipo: "atual",
            data: new Date(atual.dataFimPrevista),
          });
        resultado.push({
          ordem,
          plano,
          etapa,
          tipo: "reverso",
          data: etapa.metaInterna,
        });
      }
    }
    return resultado.filter(item => {
      const offset = businessDaysBetween(inicio, item.data);
      if (offset > 5) return false;
      if (filtro === "atrasados" && item.data >= hoje) return false;
      if (filtro === "hoje" && toDateKey(item.data) !== toDateKey(hoje))
        return false;
      if (
        filtro === "risco" &&
        !item.plano.emRisco &&
        item.etapa.visualStatus !== "risco"
      )
        return false;
      if (filtro === "liberados" && item.etapa.visualStatus !== "liberado")
        return false;
      if (filtro === "bloqueados" && item.etapa.visualStatus !== "bloqueado")
        return false;
      return true;
    });
  }, [ordens, hoje, inicio, filtro]);

  const sobrecargaPorSetorData = useMemo(() => {
    const contagens = new Map<string, number>();
    for (const item of itens) {
      if (item.tipo !== "reverso" || item.etapa.status === "concluido")
        continue;
      const key = `${item.etapa.key}:${toDateKey(item.data)}`;
      contagens.set(key, (contagens.get(key) ?? 0) + 1);
    }
    return contagens;
  }, [itens]);

  const itensPorColunaSetor = useMemo(() => {
    const agrupados = new Map<string, ItemCalendario[]>();
    for (const item of itens) {
      const coluna = bucketFor(item.data, inicio);
      if (coluna < 0) continue;
      const key = `${item.etapa.key}:${coluna}`;
      agrupados.set(key, [...(agrupados.get(key) ?? []), item]);
    }
    for (const list of agrupados.values()) {
      list.sort((a, b) =>
        a.ordem.osNumero.localeCompare(b.ordem.osNumero, "pt-BR", {
          numeric: true,
        })
      );
    }
    return agrupados;
  }, [itens, inicio]);

  return (
    <div className="space-y-4">
      <Card className="overflow-hidden border-slate-200 bg-gradient-to-r from-slate-950 via-slate-900 to-cyan-950 text-white shadow-sm">
        <div className="flex flex-col gap-4 p-4 md:flex-row md:items-center md:justify-between md:p-5">
          <div className="flex items-start gap-3">
            <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-cyan-400/15 text-cyan-200 ring-1 ring-cyan-300/20">
              <CalendarDays size={20} />
            </div>
            <div>
              <h2 className="text-lg font-semibold">Calendário comparativo</h2>
              <p className="mt-1 max-w-2xl text-sm text-slate-300">
                Compare as datas de cada etapa gravadas no PCP com as metas
                reversas calculadas a partir da entrega prometida no MubiSys.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs text-slate-300">
              Limite de O.S./setor/dia
              <Input
                type="number"
                min={0}
                max={999}
                value={limiteOsDia || ""}
                placeholder="off"
                onChange={event =>
                  setLimiteOsDia(Math.max(0, Number(event.target.value) || 0))
                }
                className="h-8 w-20 border-white/15 bg-white/10 text-white placeholder:text-slate-400"
                aria-label="Limite visual de ordens de serviço por setor e dia"
              />
            </label>
            <div className="flex rounded-lg border border-white/15 bg-white/5 p-1">
              <Button
                variant="ghost"
                size="icon"
                className="size-8 text-white hover:bg-white/10 hover:text-white"
                aria-label="Período anterior"
                onClick={() => setDeslocamento(value => value - 1)}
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
            <i className="size-2.5 rounded-full bg-sky-300" />
            Cronograma atual
          </span>
          <span className="inline-flex items-center gap-2">
            <i className="size-2.5 rounded-full bg-fuchsia-300" />
            Meta reversa
          </span>
          <span className="inline-flex items-center gap-2">
            <i className="size-2.5 rounded-full bg-emerald-300" />
            Etapa liberada
          </span>
          <span className="inline-flex items-center gap-2">
            <i className="size-2.5 rounded-full bg-rose-300" />
            Atraso ou risco
          </span>
          <span className="text-slate-400">
            A diferença aparece em dias úteis; limite “off” desativa o alerta de
            carga.
          </span>
        </div>
      </Card>

      {semPrazoMubiSys > 0 && (
        <Card className="flex flex-col gap-3 border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 sm:flex-row sm:items-center sm:justify-between">
          <p>
            <strong>
              {semPrazoMubiSys} O.S. sem data de entrega no MubiSys.
            </strong>{" "}
            Para essas ordens, a tela sinaliza que está usando o prazo interno
            antigo do PCP; a previsão não substitui a promessa do MubiSys.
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

      <div
        className="flex flex-wrap gap-2"
        role="group"
        aria-label="Filtrar etapas do calendário"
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

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="min-w-[1180px]">
          <div className="grid grid-cols-[190px_repeat(7,minmax(140px,1fr))] border-b border-slate-200 bg-slate-50/90 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <div className="sticky left-0 z-10 border-r border-slate-200 bg-slate-50 px-4 py-3">
              Setor
            </div>
            <div className="border-r border-slate-200 px-3 py-3 text-rose-700">
              Atrasados
            </div>
            {datas.map((date, index) => (
              <div
                key={toDateKey(date)}
                className={`border-r border-slate-200 px-3 py-3 last:border-r-0 ${index === 0 ? "bg-cyan-50/70 text-cyan-900" : ""}`}
              >
                <span className="block">
                  {index === 0
                    ? "Hoje"
                    : `+${index} dia${index > 1 ? "s" : ""}`}
                </span>
                <span className="mt-1 block text-[10px] font-medium normal-case text-slate-400">
                  {formatarDataPcp(date)}
                </span>
              </div>
            ))}
          </div>

          {PCP_STAGES.map(stage => (
            <div
              key={stage.key}
              className="grid min-h-28 grid-cols-[190px_repeat(7,minmax(140px,1fr))] border-b border-slate-100 last:border-b-0"
            >
              <div className="sticky left-0 z-[1] flex items-start gap-2 border-r border-slate-200 bg-white px-4 py-4">
                <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-500">
                  <Factory size={13} />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-800">
                    {stage.label}
                  </p>
                  <p className="mt-0.5 text-[10px] text-slate-400">
                    {stage.days} dia{stage.days > 1 ? "s" : ""} · depende de{" "}
                    {stage.dependencies.length
                      ? stage.dependencies
                          .map(key => stageLabel.get(key))
                          .join(", ")
                      : "—"}
                  </p>
                </div>
              </div>
              {Array.from({ length: 7 }, (_, column) => {
                const entries =
                  itensPorColunaSetor.get(`${stage.key}:${column}`) ?? [];
                const columnDate = column === 0 ? null : datas[column - 1];
                const load = columnDate
                  ? (sobrecargaPorSetorData.get(
                      `${stage.key}:${toDateKey(columnDate)}`
                    ) ?? 0)
                  : 0;
                const overloaded = limiteOsDia > 0 && load > limiteOsDia;
                return (
                  <div
                    key={column}
                    className={`min-h-28 border-r border-slate-100 p-2 last:border-r-0 ${column === 1 ? "bg-cyan-50/[0.32]" : ""} ${overloaded ? "bg-rose-50/80" : ""}`}
                  >
                    {overloaded && (
                      <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold text-rose-700">
                        <AlertTriangle size={11} />
                        {load} O.S. · acima do limite
                      </div>
                    )}
                    <div className="space-y-1.5">
                      {entries.map(item => {
                        const current = item.ordem.setores.find(
                          sector => sector.setorNome === item.etapa.key
                        );
                        const otherDate =
                          item.tipo === "atual"
                            ? item.etapa.metaInterna
                            : current
                              ? new Date(current.dataFimPrevista)
                              : item.etapa.metaInterna;
                        const diff = businessDaysBetween(otherDate, item.data);
                        const color =
                          item.tipo === "atual"
                            ? item.etapa.visualStatus === "risco"
                              ? "border-l-rose-400 bg-rose-50"
                              : "border-l-sky-400 bg-sky-50"
                            : item.etapa.visualStatus === "risco"
                              ? "border-l-rose-400 bg-rose-50"
                              : "border-l-fuchsia-400 bg-fuchsia-50";
                        return (
                          <div
                            key={`${item.ordem.id}:${item.etapa.key}:${item.tipo}`}
                            className="group relative"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setSelecionado({
                                  ordem: item.ordem,
                                  plano: item.plano,
                                })
                              }
                              className={`block w-full rounded-lg border border-slate-200 border-l-[3px] ${color} px-2.5 py-2 pr-8 text-left transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={`text-[9px] font-bold uppercase tracking-wider ${item.tipo === "atual" ? "text-sky-800" : "text-fuchsia-800"}`}
                                >
                                  {item.tipo === "atual" ? "Atual" : "Reverso"}
                                </span>
                                <span className="text-[9px] font-semibold text-slate-500">
                                  {diff === 0
                                    ? "igual"
                                    : `${diff > 0 ? "+" : "−"}${Math.abs(diff)}d`}
                                </span>
                              </div>
                              <span className="mt-0.5 block text-xs font-bold text-slate-950">
                                O.S. {item.ordem.osNumero}
                              </span>
                              <span className="block truncate text-[10px] text-slate-600">
                                {item.ordem.clienteNome}
                              </span>
                              <span className="mt-1 block text-[9px] text-slate-500">
                                {formatarDataPcp(item.data)} ·{" "}
                                {item.plano.fonteDataEntrega === "mubisys"
                                  ? "MubiSys"
                                  : "prazo PCP"}{" "}
                                {formatarDataPcp(item.plano.dataEntregaOs)}
                              </span>
                            </button>
                            {podeConcluir && (
                              <button
                                type="button"
                                title={`Concluir O.S. ${item.ordem.osNumero}`}
                                aria-label={`Concluir O.S. ${item.ordem.osNumero}`}
                                disabled={concluirOrdemMutation.isPending}
                                onClick={() => {
                                  const confirmou = window.confirm(
                                    `Concluir a O.S. ${item.ordem.osNumero} e removê-la dos quadros do PCP?`,
                                  );
                                  if (confirmou) {
                                    concluirOrdemMutation.mutate({ ordemId: item.ordem.id });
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
                      {entries.length === 0 && (
                        <span className="px-1 text-[10px] text-slate-300">
                          —
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <p className="text-xs text-slate-500">
        Os cartões “Atual” representam as datas de etapa salvas no PCP;
        “Reverso” usa a entrega prometida no MubiSys para calcular as metas
        internas de cada setor.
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
