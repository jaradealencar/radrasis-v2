import { useEffect, useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, GripVertical, Loader2, Pencil, Settings2 } from "lucide-react";
import { toast } from "sonner";
import { trpc, type RouterOutputs } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Ordem = RouterOutputs["pcp"]["listar"][number];
type Setor = NonNullable<Ordem["setores"]>[number];
type Capacidade = RouterOutputs["pcp"]["listarCapacidades"][number];
type EtapaCalendario = Setor & { ordem: Ordem };

const ROTULOS: Record<string, string> = {
  projeto: "Projeto",
  corte_router: "Corte Router",
  corte_laser_co2: "Corte CO₂",
  corte_laser: "Laser Fibra",
  dobra_perfil: "Dobra de perfil",
  solda: "Solda",
  pintura: "Pintura",
  expedicao: "Expedição",
  impressao_gabarito: "Impressão de gabarito",
  impressao_3d: "Impressão 3D",
  impressao_adesivo: "Impressão de adesivo",
  montagem: "Montagem",
};

const STATUS_CARD: Record<string, string> = {
  nao_iniciado: "border-slate-200 bg-white text-slate-800",
  em_andamento: "border-sky-200 bg-sky-50 text-sky-950",
  concluido: "border-emerald-200 bg-emerald-50 text-emerald-950",
  atrasado: "border-rose-200 bg-rose-50 text-rose-950",
  bloqueado: "border-amber-200 bg-amber-50 text-amber-950",
};

const SETOR_ACCENT: Record<
  string,
  { border: string; wash: string; dot: string }
> = {
  projeto: {
    border: "border-l-indigo-500",
    wash: "bg-indigo-50/70",
    dot: "bg-indigo-500",
  },
  corte_router: {
    border: "border-l-violet-500",
    wash: "bg-violet-50/70",
    dot: "bg-violet-500",
  },
  corte_laser_co2: {
    border: "border-l-cyan-500",
    wash: "bg-cyan-50/70",
    dot: "bg-cyan-500",
  },
  corte_laser: {
    border: "border-l-blue-500",
    wash: "bg-blue-50/70",
    dot: "bg-blue-500",
  },
  dobra_perfil: {
    border: "border-l-amber-500",
    wash: "bg-amber-50/70",
    dot: "bg-amber-500",
  },
  solda: {
    border: "border-l-orange-500",
    wash: "bg-orange-50/70",
    dot: "bg-orange-500",
  },
  pintura: {
    border: "border-l-rose-500",
    wash: "bg-rose-50/70",
    dot: "bg-rose-500",
  },
  expedicao: {
    border: "border-l-emerald-500",
    wash: "bg-emerald-50/70",
    dot: "bg-emerald-500",
  },
  impressao_gabarito: {
    border: "border-l-fuchsia-500",
    wash: "bg-fuchsia-50/70",
    dot: "bg-fuchsia-500",
  },
  impressao_3d: {
    border: "border-l-pink-500",
    wash: "bg-pink-50/70",
    dot: "bg-pink-500",
  },
  impressao_adesivo: {
    border: "border-l-teal-500",
    wash: "bg-teal-50/70",
    dot: "bg-teal-500",
  },
  montagem: {
    border: "border-l-sky-600",
    wash: "bg-sky-50/70",
    dot: "bg-sky-600",
  },
};

const STATUS_LABEL: Record<string, string> = {
  nao_iniciado: "Pendente",
  em_andamento: "Em andamento",
  concluido: "Concluído",
  atrasado: "Atrasado",
  bloqueado: "Bloqueado",
};

function diaIso(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

function dataIso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const asDate = value instanceof Date ? value : new Date(value);
  return Number.isFinite(asDate.getTime()) ? asDate.toISOString().slice(0, 10) : null;
}

function parseDia(value: string): Date {
  return new Date(`${value}T12:00:00.000Z`);
}

function ajustarDias(value: string, dias: number): string {
  const date = parseDia(value);
  date.setUTCDate(date.getUTCDate() + dias);
  return diaIso(date);
}

function inicioSemana(value: Date): Date {
  const date = new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate(), 12));
  const deslocamento = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - deslocamento);
  return date;
}

function formatarDia(value: string, options: Intl.DateTimeFormatOptions = {}) {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", ...options }).format(parseDia(value));
}

function diasUteisEntre(inicio: string, fim: string): string[] {
  const atual = parseDia(inicio);
  const ultimo = parseDia(fim);
  const dias: string[] = [];
  while (atual <= ultimo) {
    if (atual.getUTCDay() !== 0 && atual.getUTCDay() !== 6) dias.push(diaIso(atual));
    atual.setUTCDate(atual.getUTCDate() + 1);
  }
  return dias;
}

function formatarNumero(value: number | string) {
  const number = Number(value);
  return Number.isFinite(number) ? number.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) : "0";
}

function fonteCarga(fonte: string, manual: boolean) {
  if (manual || fonte === "manual") return "Manual";
  if (fonte === "cpq") return "CPQ";
  if (fonte === "regra_os") return "Regra por O.S.";
  return "Medida pendente";
}

export default function PCPCalendario({ ordens }: { ordens: Ordem[] }) {
  const utils = trpc.useUtils();
  const [semana, setSemana] = useState(() => inicioSemana(new Date()));
  const [configuracaoAberta, setConfiguracaoAberta] = useState(false);
  const [etapaEditada, setEtapaEditada] = useState<EtapaCalendario | null>(null);
  const [cargaEditada, setCargaEditada] = useState("");
  const [capacidadesRascunho, setCapacidadesRascunho] = useState<Record<string, string>>({});
  const [etapaMovendo, setEtapaMovendo] = useState<number | null>(null);
  const [celulaExpandida, setCelulaExpandida] = useState<{ setor: string; dia: string } | null>(null);

  const capacidadesQuery = trpc.pcp.listarCapacidades.useQuery(undefined, {
    staleTime: 30_000,
  });
  useEffect(() => {
    if (capacidadesQuery.data) {
      setCapacidadesRascunho(Object.fromEntries(capacidadesQuery.data.map((item) => [item.setorNome, String(Number(item.capacidadeDia))])));
    }
  }, [capacidadesQuery.data]);
  const atualizarCapacidade = trpc.pcp.atualizarCapacidade.useMutation({
    onSuccess: async () => {
      toast.success("Limite diário atualizado.");
      await capacidadesQuery.refetch();
    },
    onError: (error) => toast.error(error.message),
  });
  const reagendarSetor = trpc.pcp.reagendarSetor.useMutation({
    onSuccess: async () => {
      toast.success("Prazo da etapa ajustado; as dependências foram preservadas.");
      setEtapaMovendo(null);
      setEtapaEditada(null);
      await utils.pcp.listar.invalidate();
    },
    onError: (error) => {
      toast.error(error.message);
      setEtapaMovendo(null);
    },
  });
  const atualizarCarga = trpc.pcp.atualizarCarga.useMutation({
    onSuccess: async () => {
      toast.success("Carga atualizada; ela ficará protegida das próximas sincronizações.");
      setEtapaEditada(null);
      await utils.pcp.listar.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const diasSemana = useMemo(() => Array.from({ length: 5 }, (_, index) => {
    const day = new Date(semana);
    day.setUTCDate(day.getUTCDate() + index);
    return diaIso(day);
  }), [semana]);

  const etapas = useMemo(() => ordens.flatMap((ordem) => (ordem.setores ?? [])
    .filter((setor) => setor.ativo)
    .map((setor) => ({ ...setor, ordem }))), [ordens]);
  const previsaoExpedicao = useMemo(() => diasSemana.map((dia) => {
    const pedidos = ordens.filter((ordem) => {
      if (ordem.despachoStatus === "despachado") return false;
      const expedicao = ordem.setores.find((setor) => setor.ativo && setor.setorNome === "expedicao");
      return !!expedicao && dataIso(expedicao.dataFimPrevista) === dia && expedicao.status !== "concluido";
    });
    return { dia, pedidos, caixas: pedidos.length * 2 };
  }), [diasSemana, ordens]);
  const nomesSetores = useMemo(() => {
    const nomes = new Set((capacidadesQuery.data ?? []).map((item) => item.setorNome));
    for (const etapa of etapas) nomes.add(etapa.setorNome);
    const ordemPreferida = ["projeto", "corte_router", "corte_laser_co2", "corte_laser", "dobra_perfil", "solda", "pintura", "impressao_gabarito", "impressao_3d", "impressao_adesivo", "montagem", "expedicao"];
    return [...nomes].sort((a, b) => {
      const aIndex = ordemPreferida.indexOf(a);
      const bIndex = ordemPreferida.indexOf(b);
      return (aIndex < 0 ? 99 : aIndex) - (bIndex < 0 ? 99 : bIndex) || a.localeCompare(b);
    });
  }, [capacidadesQuery.data, etapas]);

  const capacidadePorSetor = useMemo(() => new Map((capacidadesQuery.data ?? []).map((item) => [item.setorNome, item])), [capacidadesQuery.data]);

  const moverSemana = (quantidade: number) => {
    setSemana((atual) => {
      const proxima = new Date(atual);
      proxima.setUTCDate(proxima.getUTCDate() + quantidade * 7);
      return proxima;
    });
  };

  const agendar = async (etapa: EtapaCalendario, destino: string) => {
    if (reagendarSetor.isPending || dataIso(etapa.dataInicio) === destino) return;
    setEtapaMovendo(etapa.id);
    reagendarSetor.mutate({ setorId: etapa.id, dataInicio: destino });
  };

  const salvarCapacidade = async (setorNome: string) => {
    const valor = Number(capacidadesRascunho[setorNome] ?? "0");
    if (!Number.isFinite(valor) || valor < 0) {
      toast.error("Informe um limite diário igual ou maior que zero.");
      return;
    }
    atualizarCapacidade.mutate({ setorNome, capacidadeDia: valor });
  };

  const salvarCarga = async () => {
    if (!etapaEditada) return;
    const valor = Number(cargaEditada.replace(",", "."));
    if (!Number.isFinite(valor) || valor < 0) {
      toast.error("Informe uma carga válida.");
      return;
    }
    atualizarCarga.mutate({ setorId: etapaEditada.id, carga: valor });
  };

  const etapaEm = (etapa: EtapaCalendario, dia: string) => {
    const inicio = dataIso(etapa.dataInicio);
    const fim = dataIso(etapa.dataFimPrevista);
    return !!inicio && !!fim && diasUteisEntre(inicio, fim).includes(dia);
  };

  const etapasVisiveisNaCelula = (setor: string, dia: string) => etapas.filter((etapa) => {
    if (etapa.setorNome !== setor) return false;
    const inicio = dataIso(etapa.dataInicio);
    const fim = dataIso(etapa.dataFimPrevista);
    if (!inicio || !fim) return false;
    const primeiroDiaVisivel = inicio < diasSemana[0] ? diasSemana.find((data) => data >= inicio && data <= fim) : inicio;
    return primeiroDiaVisivel === dia;
  });

  const cargaNoDia = (setor: string, dia: string) => etapas.filter((etapa) => etapa.setorNome === setor && etapaEm(etapa, dia))
    .reduce((total, etapa) => {
      const inicio = dataIso(etapa.dataInicio)!;
      const fim = dataIso(etapa.dataFimPrevista)!;
      const diasTrabalho = Math.max(1, diasUteisEntre(inicio, fim).length);
      return total + Number(etapa.cargaPrevista) / diasTrabalho;
    }, 0);

  const resumoCapacidade = (setor: string) => {
    const capacidade = capacidadePorSetor.get(setor);
    const limiteDia = Number(capacidade?.capacidadeDia ?? 0);
    const cargaSemana = diasSemana.reduce((total, dia) => total + cargaNoDia(setor, dia), 0);
    const capacidadeSemana = limiteDia * diasSemana.length;
    return {
      capacidade,
      cargaSemana,
      capacidadeSemana,
      percentual: capacidadeSemana > 0 ? Math.round((cargaSemana / capacidadeSemana) * 100) : null,
    };
  };

  const faixaSemana = `${formatarDia(diasSemana[0], { day: "numeric", month: "short" })} – ${formatarDia(diasSemana[4], { day: "numeric", month: "short", year: "numeric" })}`;
  const totalPrevistoExpedicao = previsaoExpedicao.reduce(
    (total, item) => total + item.pedidos.length,
    0
  );
  const setoresAcimaDoLimite = nomesSetores.filter(setor => {
    const percentual = resumoCapacidade(setor).percentual;
    return percentual !== null && percentual > 100;
  }).length;
  const abrirEdicaoEtapa = (etapa: EtapaCalendario) => {
    setCelulaExpandida(null);
    setEtapaEditada(etapa);
    setCargaEditada(String(Number(etapa.cargaPrevista)));
  };
  const renderEtapa = (etapa: EtapaCalendario, compacta = true) => {
    const inicio = dataIso(etapa.dataInicio);
    const fim = dataIso(etapa.dataFimPrevista);
    const cargaPendente = etapa.cargaFonte === "pendente" && !etapa.cargaManual;
    const visual = SETOR_ACCENT[etapa.setorNome] ?? {
      border: "border-l-slate-400",
      wash: "bg-slate-50",
      dot: "bg-slate-400",
    };
    const periodo = `${inicio ? formatarDia(inicio, { day: "2-digit", month: "2-digit" }) : "—"} – ${fim ? formatarDia(fim, { day: "2-digit", month: "2-digit" }) : "—"}`;
    return (
      <div
        key={etapa.id}
        title={`O.S. ${etapa.ordem.osNumero} · ${etapa.ordem.clienteNome} · ${periodo}`}
        className={`group flex ${compacta ? "min-h-7" : "min-h-16"} items-center gap-1 rounded-md border border-l-[3px] px-1 py-0.5 shadow-sm transition-shadow hover:shadow-md ${visual.border} ${STATUS_CARD[etapa.status] ?? "border-slate-200 bg-white text-slate-800"}`}
      >
        <button
          type="button"
          draggable={etapa.status !== "concluido" && etapaMovendo !== etapa.id}
          onDragStart={event => {
            event.dataTransfer.setData("text/plain", String(etapa.id));
            event.dataTransfer.effectAllowed = "move";
            setEtapaMovendo(etapa.id);
          }}
          onDragEnd={() => setEtapaMovendo(null)}
          aria-label={`Arrastar etapa da O.S. ${etapa.ordem.osNumero}`}
          className="shrink-0 cursor-grab text-slate-400 active:cursor-grabbing disabled:cursor-not-allowed"
          disabled={etapa.status === "concluido"}
        >
          <GripVertical size={13} />
        </button>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="flex min-w-0 items-center justify-between gap-1">
            <span className="truncate text-[9px] font-bold">
              O.S. {etapa.ordem.osNumero}
            </span>
            <span className="shrink-0 text-[8px] font-semibold">
              {formatarNumero(etapa.cargaPrevista)} {etapa.cargaUnidade}
            </span>
          </div>
          <div className="mt-0.5 flex min-w-0 items-center justify-between gap-1 text-[8px] text-muted-foreground">
            <span className="truncate">{periodo}</span>
            <span
              className="flex shrink-0 items-center gap-1"
              title={STATUS_LABEL[etapa.status] ?? etapa.status}
            >
              <span
                className={`size-1.5 rounded-full ${etapa.status === "atrasado" ? "bg-rose-500" : etapa.status === "concluido" ? "bg-emerald-500" : etapa.status === "em_andamento" ? "bg-sky-500" : etapa.status === "bloqueado" ? "bg-amber-500" : "bg-slate-400"}`}
              />
              {cargaPendente && (
                <span className="font-semibold text-amber-700">!</span>
              )}
            </span>
          </div>
          {!compacta && (
            <div className="mt-1 flex flex-wrap items-center gap-1 text-[10px]">
              <span className="truncate text-muted-foreground">
                {etapa.ordem.clienteNome}
              </span>
              <Badge variant="outline" className="h-4 px-1 text-[9px]">
                {fonteCarga(etapa.cargaFonte, etapa.cargaManual)}
              </Badge>
              <Badge variant="outline" className="h-4 px-1 text-[9px]">
                {STATUS_LABEL[etapa.status] ?? etapa.status}
              </Badge>
              {cargaPendente && (
                <Badge
                  variant="outline"
                  className="h-4 border-amber-300 px-1 text-[9px] text-amber-800"
                >
                  Revisar medida
                </Badge>
              )}
            </div>
          )}
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Editar carga da O.S. ${etapa.ordem.osNumero}`}
          title="Ajustar carga e prazo"
          className="size-5 shrink-0 text-slate-400 hover:text-sky-700"
          onClick={() => abrirEdicaoEtapa(etapa)}
        >
          <Pencil size={12} />
        </Button>
      </div>
    );
  };
  const tarefasDaCelulaExpandida = celulaExpandida
    ? etapasVisiveisNaCelula(celulaExpandida.setor, celulaExpandida.dia)
    : [];

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-gradient-to-r from-sky-50 via-white to-violet-50 px-3 py-2 shadow-sm">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-sky-600 text-white shadow-sm">
            <CalendarDays size={17} />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-bold leading-tight">
              Calendário por setor
            </h2>
            <p className="truncate text-[10px] text-muted-foreground">
              {faixaSemana} · arraste a O.S. para reagendar
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Semana anterior"
            onClick={() => moverSemana(-1)}
          >
            <ChevronLeft size={16} />
          </Button>
          <span className="min-w-24 px-1 text-center text-xs font-semibold sm:min-w-28">
            {faixaSemana}
          </span>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Próxima semana"
            onClick={() => moverSemana(1)}
          >
            <ChevronRight size={16} />
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-8 px-2 text-xs"
            onClick={() => setSemana(inicioSemana(new Date()))}
          >
            Hoje
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1 px-2 text-xs"
            onClick={() => setConfiguracaoAberta(true)}
          >
            <Settings2 size={14} />
            Limites
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 px-1 text-[10px] text-muted-foreground">
        <Badge
          variant="secondary"
          className="h-5 bg-sky-100 px-1.5 text-sky-800"
        >
          {etapas.length} etapas
        </Badge>
        <Badge
          variant="secondary"
          className="h-5 bg-emerald-100 px-1.5 text-emerald-800"
        >
          Expedição: {totalPrevistoExpedicao} O.S.
        </Badge>
        {setoresAcimaDoLimite > 0 && (
          <Badge variant="destructive" className="h-5 px-1.5">
            {setoresAcimaDoLimite} setores acima do limite
          </Badge>
        )}
        <span className="ml-auto hidden sm:inline">
          CPQ = medida vinculada · ! = medida pendente
        </span>
      </div>

      <Card className="overflow-hidden border-slate-200 shadow-sm">
        <div className="overflow-x-auto">
          <div className="min-w-[760px]">
            <div className="grid grid-cols-[150px_repeat(5,minmax(122px,1fr))] border-b bg-slate-100/90">
              <div className="flex items-center px-2 text-[9px] font-bold uppercase tracking-wide text-slate-500">
                Setor · carga semanal
              </div>
              {diasSemana.map((dia, index) => {
                const hoje = dia === diaIso(inicioSemana(new Date()));
                return (
                  <div
                    key={dia}
                    className={`border-l px-2 py-1 text-center ${hoje ? "bg-sky-100/80" : ""}`}
                  >
                    <div
                      className={`text-[9px] font-semibold uppercase ${hoje ? "text-sky-700" : "text-slate-500"}`}
                    >
                      {["SEG", "TER", "QUA", "QUI", "SEX"][index]}
                    </div>
                    <div
                      className={`text-xs font-bold ${hoje ? "text-sky-800" : "text-slate-800"}`}
                    >
                      {formatarDia(dia, { day: "numeric", month: "short" })}
                    </div>
                  </div>
                );
              })}
            </div>
            {nomesSetores.map(setor => {
              const capacidade = capacidadePorSetor.get(setor);
              const limite = Number(capacidade?.capacidadeDia ?? 0);
              const resumo = resumoCapacidade(setor);
              const pct = resumo.percentual ?? 0;
              const cor = SETOR_ACCENT[setor] ?? {
                border: "border-l-slate-400",
                wash: "bg-slate-50",
                dot: "bg-slate-400",
              };
              return (
                <div
                  key={setor}
                  className="grid min-h-11 grid-cols-[150px_repeat(5,minmax(122px,1fr))] border-b last:border-b-0"
                >
                  <div
                    className={`flex min-w-0 flex-col justify-center border-l-[3px] px-2 py-1 ${cor.border} ${cor.wash}`}
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span
                        className={`size-1.5 shrink-0 rounded-full ${cor.dot}`}
                      />
                      <span className="truncate text-[10px] font-bold text-slate-800">
                        {capacidade?.rotulo ??
                          ROTULOS[setor] ??
                          setor.replace(/_/g, " ")}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-1 text-[8px] text-muted-foreground">
                      <span className="truncate">
                        {formatarNumero(resumo.cargaSemana)} /{" "}
                        {formatarNumero(resumo.capacidadeSemana)}{" "}
                        {capacidade?.unidade ?? "un"}
                      </span>
                      <span
                        className={
                          pct > 100
                            ? "shrink-0 font-bold text-rose-600"
                            : "shrink-0"
                        }
                      >
                        {resumo.percentual === null ? "sem limite" : `${pct}%`}
                      </span>
                    </div>
                    <div className="mt-0.5 h-0.5 overflow-hidden rounded-full bg-slate-200">
                      <div
                        className={`h-full ${pct > 100 ? "bg-rose-500" : pct >= 80 ? "bg-amber-500" : "bg-sky-500"}`}
                        style={{ width: `${Math.min(100, pct)}%` }}
                      />
                    </div>
                  </div>
                  {diasSemana.map(dia => {
                    const carga = cargaNoDia(setor, dia);
                    const percentual =
                      limite > 0 ? Math.round((carga / limite) * 100) : null;
                    const excedeu = limite > 0 && carga > limite;
                    const tarefas = etapasVisiveisNaCelula(setor, dia);
                    const hoje = dia === diaIso(inicioSemana(new Date()));
                    return (
                      <div
                        key={`${setor}-${dia}`}
                        onDragOver={event => event.preventDefault()}
                        onDrop={event => {
                          event.preventDefault();
                          const id = Number(
                            event.dataTransfer.getData("text/plain")
                          );
                          const etapa = etapas.find(item => item.id === id);
                          if (etapa?.setorNome === setor)
                            void agendar(etapa, dia);
                          else if (etapa)
                            toast.info(
                              "Para trocar o prazo, solte a etapa em outro dia da mesma linha."
                            );
                        }}
                        className={`min-w-0 border-l px-1 py-1 transition-colors ${hoje ? "bg-sky-50/60" : ""} ${etapaMovendo !== null ? "" : "hover:bg-slate-50"}`}
                      >
                        <div
                          className="mb-0.5 flex items-center justify-between gap-1 text-[8px] leading-none text-muted-foreground"
                          title={
                            limite > 0
                              ? `${formatarNumero(carga)} de ${formatarNumero(limite)} ${capacidade?.unidade}/dia`
                              : "Limite diário não configurado"
                          }
                        >
                          <span className="truncate">
                            {limite > 0
                              ? `${formatarNumero(carga)} / ${formatarNumero(limite)} ${capacidade?.unidade}`
                              : "limite pendente"}
                          </span>
                          {percentual !== null && (
                            <span
                              className={
                                excedeu
                                  ? "shrink-0 font-bold text-rose-600"
                                  : "shrink-0"
                              }
                            >
                              {excedeu ? "!" : `${percentual}%`}
                            </span>
                          )}
                        </div>
                        <div className="flex min-h-7 items-center gap-1">
                          {tarefas[0] ? (
                            renderEtapa(tarefas[0])
                          ) : (
                            <span className="px-1 text-[9px] text-slate-300">
                              —
                            </span>
                          )}
                          {tarefas.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setCelulaExpandida({ setor, dia })}
                              className="shrink-0 rounded bg-slate-100 px-1.5 py-1 text-[9px] font-bold text-slate-600 hover:bg-sky-100 hover:text-sky-800"
                              aria-label={`Ver mais ${tarefas.length - 1} O.S. de ${capacidade?.rotulo ?? ROTULOS[setor] ?? setor} em ${formatarDia(dia, { day: "numeric", month: "long" })}`}
                            >
                              +{tarefas.length - 1}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
            {nomesSetores.length === 0 && (
              <div className="p-6 text-center text-xs text-muted-foreground">
                Os setores e as etapas das O.S. aparecerão aqui.
              </div>
            )}
          </div>
        </div>
      </Card>

      <Dialog
        open={!!celulaExpandida}
        onOpenChange={open => !open && setCelulaExpandida(null)}
      >
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {celulaExpandida &&
                (capacidadePorSetor.get(celulaExpandida.setor)?.rotulo ??
                  ROTULOS[celulaExpandida.setor] ??
                  celulaExpandida.setor)}{" "}
              ·{" "}
              {celulaExpandida &&
                formatarDia(celulaExpandida.dia, {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                })}
            </DialogTitle>
            <DialogDescription>
              Ordens previstas para este setor e dia. Arraste uma O.S. para
              reagendar ou use o lápis para ajustar carga e prazo.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {tarefasDaCelulaExpandida.map(etapa => renderEtapa(etapa, false))}
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={configuracaoAberta} onOpenChange={setConfiguracaoAberta}>
        <DialogContent className="max-h-[85vh] max-w-xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Limites diários por setor</DialogTitle>
            <DialogDescription>Informe a capacidade de cada setor por dia útil. Zero significa que o limite ainda não foi configurado.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {capacidadesQuery.isLoading ? <div className="flex justify-center p-8"><Loader2 className="animate-spin" /></div> : (capacidadesQuery.data ?? []).map((item: Capacidade) => (
              <div key={item.setorNome} className="grid grid-cols-[1fr_130px_auto] items-center gap-2 rounded-lg border p-3">
                <div>
                  <div className="text-sm font-medium">{item.rotulo}</div>
                  <div className="text-xs text-muted-foreground">{item.unidade} por dia</div>
                </div>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  aria-label={`Limite diário de ${item.rotulo}`}
                  value={capacidadesRascunho[item.setorNome] ?? String(Number(item.capacidadeDia))}
                  onChange={(event) => setCapacidadesRascunho((atual) => ({ ...atual, [item.setorNome]: event.target.value }))}
                />
                <Button size="sm" onClick={() => void salvarCapacidade(item.setorNome)} disabled={atualizarCapacidade.isPending}>
                  {atualizarCapacidade.isPending ? <Loader2 className="animate-spin" /> : "Salvar"}
                </Button>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!etapaEditada} onOpenChange={(open) => !open && setEtapaEditada(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ajustar etapa do PCP</DialogTitle>
            <DialogDescription>
              {etapaEditada && `O.S. ${etapaEditada.ordem.osNumero} · ${ROTULOS[etapaEditada.setorNome] ?? etapaEditada.setorNome}`}
            </DialogDescription>
          </DialogHeader>
          {etapaEditada && <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium" htmlFor="pcp-carga">Carga prevista ({etapaEditada.cargaUnidade})</label>
              <Input id="pcp-carga" type="number" min="0" step="0.01" value={cargaEditada} onChange={(event) => setCargaEditada(event.target.value)} />
              <p className="text-xs text-muted-foreground">Ao salvar, a carga passa a ser manual e não será substituída pela próxima sincronização do MubiSys.</p>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium" htmlFor="pcp-data-inicio">Início</label>
              <Input
                id="pcp-data-inicio"
                type="date"
                value={dataIso(etapaEditada.dataInicio) ?? ""}
                onChange={(event) => {
                  const value = event.target.value;
                  if (value) void agendar(etapaEditada, value);
                }}
              />
              <p className="text-xs text-muted-foreground">O término é recalculado com a duração atual e os dias úteis.</p>
            </div>
          </div>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEtapaEditada(null)}>Fechar</Button>
            <Button onClick={() => void salvarCarga()} disabled={atualizarCarga.isPending || !etapaEditada}>
              {atualizarCarga.isPending && <Loader2 className="animate-spin" />}Salvar carga
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
