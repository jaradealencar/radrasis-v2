import { useEffect, useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, GripVertical, Loader2, Pencil, Settings2 } from "lucide-react";
import { toast } from "sonner";
import { trpc, type RouterOutputs } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

type Ordem = RouterOutputs["pcp"]["listar"][number];
type Setor = NonNullable<Ordem["setores"]>[number];
type Capacidade = RouterOutputs["pcp"]["listarCapacidades"][number];
type EtapaCalendario = Setor & { ordem: Ordem };

const ROTULOS: Record<string, string> = {
  projeto: "Projeto",
  corte_router: "Corte Router",
  corte_laser_co2: "Corte CO₂",
  corte_laser: "Corte laser fibra",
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
  nao_iniciado: "border-slate-200 bg-white",
  em_andamento: "border-blue-200 bg-blue-50",
  concluido: "border-emerald-200 bg-emerald-50",
  atrasado: "border-red-200 bg-red-50",
  bloqueado: "border-amber-200 bg-amber-50",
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
  const [setorSelecionado, setSetorSelecionado] = useState("todos");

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

  const setoresNaGrade = setorSelecionado === "todos" ? nomesSetores : [setorSelecionado];

  const faixaSemana = `${formatarDia(diasSemana[0], { day: "numeric", month: "short" })} – ${formatarDia(diasSemana[4], { day: "numeric", month: "short", year: "numeric" })}`;

  return (
    <div className="space-y-4">
      <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold"><CalendarDays size={19} />Calendário de produção</h2>
          <p className="mt-1 text-sm text-muted-foreground">Arraste uma etapa para outro dia útil. A duração é mantida; os limites mostram a carga por dia.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="icon" aria-label="Semana anterior" onClick={() => moverSemana(-1)}><ChevronLeft /></Button>
          <span className="min-w-44 text-center text-sm font-medium">{faixaSemana}</span>
          <Button variant="outline" size="icon" aria-label="Próxima semana" onClick={() => moverSemana(1)}><ChevronRight /></Button>
          <Button variant="outline" onClick={() => setSemana(inicioSemana(new Date()))}>Hoje</Button>
          <Button variant="outline" className="gap-2" onClick={() => setConfiguracaoAberta(true)}><Settings2 size={16} />Limites</Button>
        </div>
      </Card>

      <Card className="p-4">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="font-semibold">Previsão de despacho</h3>
            <p className="text-xs text-muted-foreground">O.S. previstas por dia e estimativa de 2 caixas por pedido. Arraste a etapa de expedição para ajustar uma data.</p>
          </div>
          <span className="text-sm font-medium">{previsaoExpedicao.reduce((total, item) => total + item.pedidos.length, 0)} O.S. · {previsaoExpedicao.reduce((total, item) => total + item.caixas, 0)} caixas nesta semana</span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {previsaoExpedicao.map(({ dia, pedidos, caixas }) => (
            <div key={dia} className="rounded-lg border bg-muted/20 p-3 text-center">
              <div className="text-xs uppercase text-muted-foreground">{formatarDia(dia, { weekday: "short" })} · {formatarDia(dia, { day: "numeric", month: "short" })}</div>
              <div className="mt-1 text-xl font-semibold">{pedidos.length} <span className="text-sm font-normal">O.S.</span></div>
              <div className="text-xs text-muted-foreground">{caixas} caixas</div>
              {pedidos.length > 0 && <div className="mt-2 space-y-0.5 text-left text-[11px] text-muted-foreground">{pedidos.map((ordem) => <div key={ordem.id} className="truncate">OS {ordem.osNumero} · {ordem.clienteNome}</div>)}</div>}
            </div>
          ))}
        </div>
      </Card>

      <Tabs value={setorSelecionado} onValueChange={setSetorSelecionado}>
        <TabsList aria-label="Filtrar calendário por setor" className="grid h-auto w-full grid-cols-2 justify-start gap-1 overflow-x-auto p-1 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          <TabsTrigger value="todos" className="h-auto min-h-12 flex-col items-start justify-center gap-0.5 px-3 py-2 text-left">
            <span>Visão geral</span>
            <span className="text-[10px] font-normal text-muted-foreground">Todos os setores</span>
          </TabsTrigger>
          {nomesSetores.map((setor) => {
            const resumo = resumoCapacidade(setor);
            return (
              <TabsTrigger key={setor} value={setor} className="h-auto min-h-12 flex-col items-start justify-center gap-0.5 px-3 py-2 text-left">
                <span className="max-w-full truncate">{resumo.capacidade?.rotulo ?? ROTULOS[setor] ?? setor.replace(/_/g, " ")}</span>
                <span className={`text-[10px] font-normal ${resumo.percentual !== null && resumo.percentual > 100 ? "text-red-600" : "text-muted-foreground"}`}>
                  {resumo.percentual === null ? "Limite pendente" : `${resumo.percentual}% da semana`}
                </span>
              </TabsTrigger>
            );
          })}
        </TabsList>

        <TabsContent value={setorSelecionado} className="mt-3 space-y-3">
          <Card className="p-4">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h3 className="font-semibold">Índice de capacidade preenchida</h3>
                <p className="text-xs text-muted-foreground">Carga prevista nesta semana comparada à capacidade diária configurada para os cinco dias úteis.</p>
              </div>
              <span className="text-xs text-muted-foreground">{faixaSemana}</span>
            </div>
            <div className={`grid gap-3 ${setoresNaGrade.length === 1 ? "grid-cols-1" : "sm:grid-cols-2 xl:grid-cols-3"}`}>
              {setoresNaGrade.map((setor) => {
                const resumo = resumoCapacidade(setor);
                const acimaDoLimite = resumo.percentual !== null && resumo.percentual > 100;
                const larguraBarra = Math.min(100, resumo.percentual ?? 0);
                return (
                  <div key={setor} className="rounded-lg border bg-background p-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium">{resumo.capacidade?.rotulo ?? ROTULOS[setor] ?? setor.replace(/_/g, " ")}</div>
                        <div className="mt-1 text-xs text-muted-foreground">
                          {resumo.capacidade && resumo.capacidadeSemana > 0
                            ? `${formatarNumero(resumo.cargaSemana)} / ${formatarNumero(resumo.capacidadeSemana)} ${resumo.capacidade.unidade} na semana`
                            : "Limite diário ainda não configurado"}
                        </div>
                      </div>
                      <Badge variant={acimaDoLimite ? "destructive" : "secondary"} className="shrink-0">
                        {resumo.percentual === null ? "Pendente" : `${resumo.percentual}%`}
                      </Badge>
                    </div>
                    {resumo.percentual !== null && (
                      <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={`Capacidade semanal de ${resumo.capacidade?.rotulo ?? setor}`} aria-valuenow={Math.min(100, resumo.percentual)} aria-valuetext={`${resumo.percentual}% utilizado`} aria-valuemin={0} aria-valuemax={100}>
                        <div className={`h-full rounded-full ${acimaDoLimite ? "bg-red-500" : resumo.percentual >= 80 ? "bg-amber-500" : "bg-primary"}`} style={{ width: `${larguraBarra}%` }} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>

          <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <div className="min-w-[1000px]">
            <div className="grid grid-cols-[190px_repeat(5,minmax(150px,1fr))] border-b bg-muted/40">
              <div className="p-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Setor / limite diário</div>
              {diasSemana.map((dia) => (
                <div key={dia} className={`border-l p-3 text-center ${dia === diaIso(inicioSemana(new Date())) ? "bg-primary/5" : ""}`}>
                  <div className="text-xs uppercase text-muted-foreground">{formatarDia(dia, { weekday: "short" })}</div>
                  <div className="font-semibold">{formatarDia(dia, { day: "numeric", month: "short" })}</div>
                </div>
              ))}
            </div>
            {setoresNaGrade.map((setor) => {
              const capacidade = capacidadePorSetor.get(setor);
              const limite = Number(capacidade?.capacidadeDia ?? 0);
              return (
                <div key={setor} className="grid min-h-32 grid-cols-[190px_repeat(5,minmax(150px,1fr))] border-b last:border-b-0">
                  <div className="bg-muted/20 p-3">
                    <div className="font-medium">{capacidade?.rotulo ?? ROTULOS[setor] ?? setor.replace(/_/g, " ")}</div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      Limite: {capacidade ? `${formatarNumero(capacidade.capacidadeDia)} ${capacidade.unidade}/dia` : "não configurado"}
                    </div>
                  </div>
                  {diasSemana.map((dia) => {
                    const carga = cargaNoDia(setor, dia);
                    const percentual = limite > 0 ? Math.min(100, Math.round((carga / limite) * 100)) : 0;
                    const excedeu = limite > 0 && carga > limite;
                    return (
                      <div
                        key={`${setor}-${dia}`}
                        onDragOver={(event) => event.preventDefault()}
                        onDrop={(event) => {
                          event.preventDefault();
                          const id = Number(event.dataTransfer.getData("text/plain"));
                          const etapa = etapas.find((item) => item.id === id);
                          if (etapa?.setorNome === setor) void agendar(etapa, dia);
                          else if (etapa) toast.info("Para trocar o prazo, solte a etapa em outro dia da mesma linha.");
                        }}
                        className={`min-h-32 border-l p-2 transition-colors ${dia === diaIso(inicioSemana(new Date())) ? "bg-primary/[0.025]" : ""} ${etapaMovendo !== null ? "" : "hover:bg-muted/30"}`}
                      >
                        {limite > 0 ? (
                          <div className="mb-2" title={`${formatarNumero(carga)} de ${formatarNumero(limite)} ${capacidade?.unidade}/dia`}>
                            <div className="mb-1 flex justify-between text-[10px] text-muted-foreground">
                              <span>{formatarNumero(carga)} / {formatarNumero(limite)} {capacidade?.unidade}</span>
                              <span className={excedeu ? "font-semibold text-red-600" : ""}>{excedeu ? "Acima" : `${percentual}%`}</span>
                            </div>
                            <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className={`h-full rounded-full ${excedeu ? "bg-red-500" : "bg-primary"}`} style={{ width: `${percentual}%` }} /></div>
                          </div>
                        ) : (
                          <div className="mb-2 text-[10px] text-amber-700">Defina o limite diário</div>
                        )}
                        <div className="space-y-1.5">
                          {etapasVisiveisNaCelula(setor, dia).map((etapa) => {
                            const inicio = dataIso(etapa.dataInicio);
                            const fim = dataIso(etapa.dataFimPrevista);
                            const cargaPendente = etapa.cargaFonte === "pendente" && !etapa.cargaManual;
                            return (
                              <div key={etapa.id} className={`group rounded-md border p-2 shadow-sm ${STATUS_CARD[etapa.status] ?? "border-slate-200 bg-white"}`}>
                                <div className="flex items-start gap-1">
                                  <button
                                    type="button"
                                    draggable={etapa.status !== "concluido" && etapaMovendo !== etapa.id}
                                    onDragStart={(event) => {
                                      event.dataTransfer.setData("text/plain", String(etapa.id));
                                      event.dataTransfer.effectAllowed = "move";
                                      setEtapaMovendo(etapa.id);
                                    }}
                                    onDragEnd={() => setEtapaMovendo(null)}
                                    aria-label={`Arrastar etapa da O.S. ${etapa.ordem.osNumero}`}
                                    className="mt-0.5 cursor-grab text-muted-foreground active:cursor-grabbing disabled:cursor-not-allowed"
                                    disabled={etapa.status === "concluido"}
                                  ><GripVertical size={14} /></button>
                                  <div className="min-w-0 flex-1">
                                    <div className="truncate text-xs font-semibold">O.S. {etapa.ordem.osNumero}</div>
                                    <div className="truncate text-[11px] text-muted-foreground">{etapa.ordem.clienteNome}</div>
                                    <div className="mt-1 text-[11px]">{formatarNumero(etapa.cargaPrevista)} {etapa.cargaUnidade}</div>
                                    <div className="mt-1 flex flex-wrap items-center gap-1">
                                      <Badge variant="outline" className="px-1.5 py-0 text-[9px]">{fonteCarga(etapa.cargaFonte, etapa.cargaManual)}</Badge>
                                      {cargaPendente && <Badge variant="outline" className="border-amber-300 px-1.5 py-0 text-[9px] text-amber-800">Revisar</Badge>}
                                    </div>
                                    <div className="mt-1 text-[10px] text-muted-foreground">{inicio ? formatarDia(inicio, { day: "2-digit", month: "2-digit" }) : "—"} – {fim ? formatarDia(fim, { day: "2-digit", month: "2-digit" }) : "—"}</div>
                                  </div>
                                  <Button
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label={`Editar carga da O.S. ${etapa.ordem.osNumero}`}
                                    title="Ajustar carga e prazo"
                                    onClick={() => { setEtapaEditada(etapa); setCargaEditada(String(Number(etapa.cargaPrevista))); }}
                                  ><Pencil size={13} /></Button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
            {setoresNaGrade.every((setor) => !etapas.some((etapa) => etapa.setorNome === setor)) && <div className="p-10 text-center text-sm text-muted-foreground">As etapas das O.S. ativas aparecerão aqui.</div>}
          </div>
        </div>
          </Card>
        </TabsContent>
      </Tabs>

      <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground">
        <span>CPQ = medida do snapshot ligado à O.S.</span>
        <span>Regra por O.S. = projeto ou 2 caixas por ordem.</span>
        <span>Medida pendente = falta dado no CPQ; ajuste na etapa.</span>
      </div>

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
