import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleDashed,
  Clock3,
  Pencil,
  Search,
  TriangleAlert,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { trpc, type RouterOutputs } from "@/lib/trpc";
import PCPLinkMubiSys from "@/components/PCPLinkMubiSys";

type Ordem = RouterOutputs["pcp"]["listar"][number];
type Setor = NonNullable<Ordem["setores"]>[number];
type DataValue = Date | string | null | undefined;

const ROTULOS: Record<string, string> = {
  projeto: "Projeto",
  corte_router: "Corte Router",
  corte_laser_co2: "Corte laser CO₂",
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

const COR_ETAPA: Record<string, string> = {
  projeto: "#4338ca",
  corte_router: "#7c3aed",
  corte_laser_co2: "#0891b2",
  corte_laser: "#2563eb",
  dobra_perfil: "#ca8a04",
  solda: "#ea580c",
  pintura: "#e11d48",
  expedicao: "#16a34a",
  impressao_gabarito: "#c026d3",
  impressao_3d: "#db2777",
  impressao_adesivo: "#0f766e",
  montagem: "#0284c7",
};

const STATUS_LABEL: Record<string, string> = {
  nao_iniciado: "Pendente",
  em_andamento: "Em andamento",
  concluido: "Concluída",
  atrasado: "Atrasada",
  bloqueado: "Bloqueada",
};

const STATUS_ESTILO: Record<
  string,
  { background: string; color: string; border: string }
> = {
  nao_iniciado: { background: "#f8fafc", color: "#334155", border: "#94a3b8" },
  em_andamento: { background: "#e0f2fe", color: "#075985", border: "#0284c7" },
  concluido: { background: "#ecfdf3", color: "#166534", border: "#16a34a" },
  atrasado: { background: "#fff1f2", color: "#9f1239", border: "#e11d48" },
  bloqueado: { background: "#fff7ed", color: "#9a3412", border: "#ea580c" },
};

const COLUNA_ETAPA = 208;
const LARGURA_DIA = 44;

function dataKey(value: DataValue): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime())
    ? date.toISOString().slice(0, 10)
    : null;
}

function parseDia(key: string): Date {
  return new Date(`${key}T12:00:00.000Z`);
}

function moverDia(key: string, quantidade: number): string {
  const date = parseDia(key);
  date.setUTCDate(date.getUTCDate() + quantidade);
  return date.toISOString().slice(0, 10);
}

function formatarData(
  value: DataValue,
  options: Intl.DateTimeFormatOptions = {}
): string {
  const key = dataKey(value);
  if (!key) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "UTC",
    ...options,
  }).format(parseDia(key));
}

function diasEntre(inicio: string, fim: string): number {
  return Math.round(
    (parseDia(fim).getTime() - parseDia(inicio).getTime()) / 86_400_000
  );
}

function diasDoCalendario(inicio: string, fim: string): string[] {
  const quantidade = Math.max(0, diasEntre(inicio, fim));
  return Array.from({ length: quantidade + 1 }, (_, index) =>
    moverDia(inicio, index)
  );
}

function obterEtapas(ordem: Ordem): Setor[] {
  return (ordem.setores ?? [])
    .filter(setor => setor.ativo)
    .slice()
    .sort(
      (a, b) =>
        a.sequencia - b.sequencia || a.setorNome.localeCompare(b.setorNome)
    );
}

function nomeEtapa(nome: string): string {
  return (
    ROTULOS[nome] ??
    nome.replace(/_/g, " ").replace(/\b\w/g, letra => letra.toUpperCase())
  );
}

function obterPrazo(ordem: Ordem): { key: string | null; rotulo: string } {
  const prazoMubiSys = dataKey(ordem.dataEntregaMubiSys);
  return prazoMubiSys
    ? { key: prazoMubiSys, rotulo: "Entrega" }
    : { key: dataKey(ordem.dataPrazo), rotulo: "Prazo PCP" };
}

function obterJanela(ordem: Ordem, etapas: Setor[]): string[] {
  const inicios = etapas
    .map(etapa => dataKey(etapa.dataInicio))
    .filter((dia): dia is string => Boolean(dia));
  const fins = etapas
    .map(etapa => dataKey(etapa.dataFimPrevista))
    .filter((dia): dia is string => Boolean(dia));
  const prazo = obterPrazo(ordem).key;
  const inicio =
    inicios.sort()[0] ??
    dataKey(ordem.dataEntrada) ??
    dataKey(ordem.dataPrazo)!;
  const fim =
    [...fins, prazo, dataKey(ordem.dataPrazo)]
      .filter((dia): dia is string => Boolean(dia))
      .sort()
      .at(-1) ?? inicio;
  let primeiroDia = moverDia(inicio, -1);
  let ultimoDia = moverDia(fim, 2);
  if (diasEntre(primeiroDia, ultimoDia) > 44)
    primeiroDia = moverDia(ultimoDia, -44);
  return diasDoCalendario(primeiroDia, ultimoDia);
}

function statusAtual(etapas: Setor[]): { rotulo: string; status: string } {
  const atual = etapas.find(etapa => etapa.status !== "concluido");
  return atual
    ? { rotulo: nomeEtapa(atual.setorNome), status: atual.status }
    : { rotulo: "Concluída", status: "concluido" };
}

function obterAtraso(ordem: Ordem, etapas: Setor[], hoje: string): number {
  if (etapas.length > 0 && etapas.every(etapa => etapa.status === "concluido"))
    return 0;
  const prazo = obterPrazo(ordem).key;
  return prazo && prazo < hoje ? diasEntre(prazo, hoje) : 0;
}

function dataDeHoje(): string {
  const agora = new Date();
  return `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, "0")}-${String(agora.getDate()).padStart(2, "0")}`;
}

function obterResumo(ordem: Ordem) {
  const etapas = obterEtapas(ordem);
  const concluidas = etapas.filter(
    etapa => etapa.status === "concluido"
  ).length;
  const atual = statusAtual(etapas);
  return {
    etapas,
    concluidas,
    progresso: etapas.length
      ? Math.round((concluidas / etapas.length) * 100)
      : 0,
    atual,
    prazo: obterPrazo(ordem),
  };
}

function BarEtapa({
  etapa,
  inicio,
  fim,
  ordem,
  onEditarOrdem,
}: {
  etapa: Setor;
  inicio: number;
  fim: number;
  ordem: Ordem;
  onEditarOrdem: (ordem: Ordem) => void;
}) {
  const estilo = STATUS_ESTILO[etapa.status] ?? STATUS_ESTILO.nao_iniciado;
  const cor = COR_ETAPA[etapa.setorNome] ?? "#64748b";
  const largura = Math.max(1, fim - inicio + 1);
  const inicioOffset = COLUNA_ETAPA + inicio * LARGURA_DIA + 4;

  return (
    <button
      type="button"
      onClick={() => onEditarOrdem(ordem)}
      title={`${nomeEtapa(etapa.setorNome)} · ${etapa.diasAlocados} dia${etapa.diasAlocados === 1 ? "" : "s"} útil${etapa.diasAlocados === 1 ? "" : "eis"} · ${STATUS_LABEL[etapa.status] ?? etapa.status}${etapa.colaboradorNome ? ` · ${etapa.colaboradorNome}` : ""}`}
      aria-label={`Editar ${nomeEtapa(etapa.setorNome)} da O.S. ${ordem.osNumero}`}
      className="absolute top-1/2 z-10 flex h-7 -translate-y-1/2 items-center overflow-hidden rounded-full border-2 px-2 text-left text-[10px] font-semibold shadow-sm transition hover:brightness-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-1"
      style={{
        left: inicioOffset,
        width: Math.max(46, largura * LARGURA_DIA - 8),
        backgroundColor: estilo.background,
        borderColor: etapa.status === "nao_iniciado" ? cor : estilo.border,
        color: estilo.color,
      }}
    >
      <span className="truncate">
        {etapa.diasAlocados}d útil{etapa.diasAlocados === 1 ? "" : "eis"}
        {etapa.colaboradorNome && largura >= 3
          ? ` · ${etapa.colaboradorNome}`
          : ""}
      </span>
    </button>
  );
}

function LinhaProgresso({
  ordem,
  etapas,
  onEditarOrdem,
}: {
  ordem: Ordem;
  etapas: Setor[];
  onEditarOrdem: (ordem: Ordem) => void;
}) {
  const dias = useMemo(() => obterJanela(ordem, etapas), [ordem, etapas]);
  const prazo = obterPrazo(ordem);
  const prazoIndex = prazo.key ? dias.indexOf(prazo.key) : -1;
  const larguraMinima = COLUNA_ETAPA + dias.length * LARGURA_DIA;
  const posicaoPrazo =
    prazoIndex >= 0
      ? COLUNA_ETAPA + prazoIndex * LARGURA_DIA + LARGURA_DIA / 2
      : null;

  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
      <div className="relative" style={{ minWidth: larguraMinima }}>
        <div
          className="grid border-b border-slate-200 bg-slate-50"
          style={{
            gridTemplateColumns: `${COLUNA_ETAPA}px repeat(${dias.length}, ${LARGURA_DIA}px)`,
          }}
        >
          <div className="sticky left-0 z-20 flex items-center border-r border-slate-200 bg-slate-50 px-3 text-[11px] font-semibold text-slate-600">
            Etapa
          </div>
          {dias.map((key, index) => {
            const date = parseDia(key);
            const fimDeSemana =
              date.getUTCDay() === 0 || date.getUTCDay() === 6;
            const hoje = key === dataDeHoje();
            const mes =
              index === 0 || date.getUTCDate() === 1
                ? new Intl.DateTimeFormat("pt-BR", {
                    timeZone: "UTC",
                    month: "short",
                  }).format(date)
                : "";
            const marker = key === prazo.key;
            return (
              <div
                key={key}
                className={`relative flex h-[48px] flex-col items-center justify-end border-r border-slate-200 pb-1 ${fimDeSemana ? "bg-slate-100/80" : "bg-slate-50"} ${hoje ? "bg-sky-50" : ""} ${marker ? "ring-1 ring-inset ring-rose-300" : ""}`}
                title={formatarData(key, {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}
              >
                {mes && !marker && (
                  <span className="absolute left-0.5 top-0.5 text-[8px] font-semibold uppercase tracking-wide text-slate-400">
                    {mes}
                  </span>
                )}
                <span
                  className={`text-[11px] font-semibold ${hoje ? "text-sky-700" : "text-slate-700"}`}
                >
                  {date.getUTCDate().toString().padStart(2, "0")}
                </span>
                <span className="text-[8px] uppercase text-slate-500">
                  {new Intl.DateTimeFormat("pt-BR", {
                    timeZone: "UTC",
                    weekday: "short",
                  })
                    .format(date)
                    .replace(".", "")}
                </span>
                {marker && (
                  <span className="absolute left-1/2 top-0.5 z-30 -translate-x-1/2 rounded-sm bg-rose-600 px-1 text-[7px] font-bold text-white shadow-sm">
                    {prazo.rotulo === "Entrega" ? "Entrega" : "Prazo"}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {etapas.map(etapa => {
          const inicio = dataKey(etapa.dataInicio);
          const fim = dataKey(etapa.dataFimPrevista);
          const inicioIndex = inicio ? dias.indexOf(inicio) : -1;
          const fimIndex = fim ? dias.indexOf(fim) : -1;
          const inicioVisivel =
            inicioIndex < 0 && inicio && inicio < dias[0] ? 0 : inicioIndex;
          const fimVisivel =
            fimIndex < 0 && fim && fim > dias[dias.length - 1]
              ? dias.length - 1
              : fimIndex;
          const podeMostrarBarra =
            inicioVisivel !== null &&
            inicioVisivel >= 0 &&
            fimVisivel >= inicioVisivel;
          const cor = COR_ETAPA[etapa.setorNome] ?? "#64748b";

          return (
            <div
              key={etapa.id}
              className="relative grid min-h-10 border-b border-slate-200 last:border-b-0"
              style={{
                gridTemplateColumns: `${COLUNA_ETAPA}px repeat(${dias.length}, ${LARGURA_DIA}px)`,
              }}
            >
              <div className="sticky left-0 z-10 flex min-w-0 items-center gap-2 border-r border-slate-200 bg-white px-2.5">
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: cor }}
                />
                <div className="min-w-0 leading-tight">
                  <div className="truncate text-[11px] font-medium text-slate-800">
                    {nomeEtapa(etapa.setorNome)}
                  </div>
                  {etapa.colaboradorNome && (
                    <div className="truncate text-[9px] text-slate-500">
                      {etapa.colaboradorNome}
                    </div>
                  )}
                </div>
              </div>
              {dias.map(key => {
                const date = parseDia(key);
                const fimDeSemana =
                  date.getUTCDay() === 0 || date.getUTCDay() === 6;
                const hoje = key === dataDeHoje();
                return (
                  <div
                    key={`${etapa.id}-${key}`}
                    className={`border-r border-slate-200 ${fimDeSemana ? "bg-slate-50" : "bg-white"} ${hoje ? "bg-sky-50/70" : ""}`}
                    style={
                      fimDeSemana
                        ? {
                            backgroundImage:
                              "repeating-linear-gradient(135deg, #f8fafc 0 7px, #f1f5f9 7px 11px)",
                          }
                        : undefined
                    }
                  />
                );
              })}
              {podeMostrarBarra && (
                <BarEtapa
                  etapa={etapa}
                  inicio={inicioVisivel}
                  fim={fimVisivel}
                  ordem={ordem}
                  onEditarOrdem={onEditarOrdem}
                />
              )}
              {!inicio && (
                <span className="absolute left-[216px] top-1/2 -translate-y-1/2 text-[9px] text-slate-400">
                  Sem início previsto
                </span>
              )}
            </div>
          );
        })}

        {posicaoPrazo !== null && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 top-12 z-20 border-l-2 border-dashed border-rose-500"
            style={{ left: posicaoPrazo }}
          />
        )}
      </div>
    </div>
  );
}

function PainelProgresso({
  ordem,
  resumo,
  onEditarOrdem,
}: {
  ordem: Ordem;
  resumo: ReturnType<typeof obterResumo>;
  onEditarOrdem: (ordem: Ordem) => void;
}) {
  const liberadaEm = ordem.liberadaEm;
  const inicio = formatarData(ordem.dataEntrada, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  const liberacao = liberadaEm
    ? formatarData(liberadaEm, {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      })
    : ordem.statusLiberacaoPcp === "aguardando_revisao"
      ? "Aguardando revisão"
      : "Sem registro";

  return (
    <div className="space-y-3 bg-slate-50/70 p-3 sm:p-4">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div>
          <div className="text-sm font-semibold text-slate-800">
            Mapa de progresso <span className="text-slate-400">|</span> O.S.{" "}
            {ordem.osNumero}
          </div>
          {ordem.descricaoPedido && (
            <div className="mt-0.5 max-w-xl truncate text-[11px] text-slate-500">
              {ordem.descricaoPedido}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-end gap-x-5 gap-y-2 text-right">
          <div>
            <div className="text-[9px] font-medium uppercase tracking-wide text-slate-500">
              Entrada
            </div>
            <div className="text-[11px] font-semibold text-slate-800">
              {inicio}
            </div>
          </div>
          <div>
            <div className="text-[9px] font-medium uppercase tracking-wide text-slate-500">
              Liberação
            </div>
            <div className="text-[11px] font-semibold text-slate-800">
              {liberacao}
            </div>
          </div>
          <div>
            <div className="text-[9px] font-medium uppercase tracking-wide text-slate-500">
              Prazo calculado
            </div>
            <div className="text-[11px] font-semibold text-slate-800">
              {ordem.diasUteisTotais} dias úteis
            </div>
          </div>
          <div>
            <div className="text-[9px] font-medium uppercase tracking-wide text-slate-500">
              {resumo.prazo.rotulo}
            </div>
            <div className="text-[11px] font-semibold text-slate-800">
              {formatarData(resumo.prazo.key)}
            </div>
          </div>
        </div>
      </div>
      {resumo.etapas.length > 0 ? (
        <LinhaProgresso
          ordem={ordem}
          etapas={resumo.etapas}
          onEditarOrdem={onEditarOrdem}
        />
      ) : (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white px-4 py-8 text-center text-xs text-slate-500">
          Esta O.S. ainda não possui etapas ativas no PCP.
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
        <span>
          Fim de semana hachurado · linha vermelha marca o prazo da O.S.
        </span>
        <Button
          size="sm"
          variant="outline"
          className="h-7 gap-1 px-2 text-[10px]"
          onClick={() => onEditarOrdem(ordem)}
        >
          <Pencil size={12} /> Editar etapas e responsáveis
        </Button>
      </div>
    </div>
  );
}

export default function PCPCalendarioMapa({
  ordens,
  onEditarOrdem,
}: {
  ordens: Ordem[];
  onEditarOrdem: (ordem: Ordem) => void;
}) {
  const [busca, setBusca] = useState("");
  const [abertas, setAbertas] = useState<Set<number>>(() => new Set());
  const inicializou = useRef(false);
  const hoje = dataDeHoje();

  const ordenadas = useMemo(() => {
    const texto = busca.trim().toLocaleLowerCase("pt-BR");
    return ordens
      .filter(
        ordem =>
          !texto ||
          ordem.osNumero.toLocaleLowerCase("pt-BR").includes(texto) ||
          ordem.clienteNome.toLocaleLowerCase("pt-BR").includes(texto)
      )
      .slice()
      .sort((a, b) =>
        (obterPrazo(a).key ?? "9999-12-31").localeCompare(
          obterPrazo(b).key ?? "9999-12-31"
        )
      );
  }, [busca, ordens]);

  useEffect(() => {
    if (!inicializou.current && ordenadas.length > 0) {
      inicializou.current = true;
      setAbertas(new Set([ordenadas[0].id]));
    }
  }, [ordenadas]);

  const resumos = useMemo(
    () => new Map(ordenadas.map(ordem => [ordem.id, obterResumo(ordem)])),
    [ordenadas]
  );
  const atrasadas = ordenadas.filter(
    ordem => obterAtraso(ordem, obterEtapas(ordem), hoje) > 0
  ).length;
  const emAndamento = ordenadas.reduce(
    (total, ordem) =>
      total +
      obterEtapas(ordem).filter(etapa => etapa.status === "em_andamento")
        .length,
    0
  );
  const etapasAtivas = ordenadas.reduce(
    (total, ordem) => total + obterEtapas(ordem).length,
    0
  );

  const alternar = (id: number) =>
    setAbertas(atual => {
      const proxima = new Set(atual);
      if (proxima.has(id)) proxima.delete(id);
      else proxima.add(id);
      return proxima;
    });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge
            variant="secondary"
            className="h-6 gap-1 bg-slate-100 px-2 text-slate-700"
          >
            <CalendarDays size={12} /> {ordenadas.length} O.S.
          </Badge>
          <Badge
            variant="secondary"
            className="h-6 gap-1 bg-sky-50 px-2 text-sky-800"
          >
            <CircleDashed size={12} /> {etapasAtivas} etapas
          </Badge>
          <Badge
            variant="secondary"
            className="h-6 gap-1 bg-indigo-50 px-2 text-indigo-800"
          >
            <Clock3 size={12} /> {emAndamento} em andamento
          </Badge>
          {atrasadas > 0 && (
            <Badge variant="destructive" className="h-6 gap-1 px-2">
              <TriangleAlert size={12} /> {atrasadas} atrasadas
            </Badge>
          )}
          {atrasadas === 0 && (
            <Badge
              variant="secondary"
              className="h-6 gap-1 bg-emerald-50 px-2 text-emerald-800"
            >
              <CheckCircle2 size={12} /> Sem O.S. atrasada
            </Badge>
          )}
        </div>
        <div className="relative w-full sm:w-64">
          <Search
            size={14}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <Input
            value={busca}
            onChange={event => setBusca(event.target.value)}
            placeholder="Buscar O.S. ou cliente"
            aria-label="Buscar O.S. ou cliente"
            className="h-8 pl-8 text-xs"
          />
        </div>
      </div>

      <Card className="overflow-hidden border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1040px] table-fixed border-collapse text-left">
            <colgroup>
              <col className="w-[180px]" />
              <col />
              <col className="w-[150px]" />
              <col className="w-[250px]" />
              <col className="w-[170px]" />
            </colgroup>
            <thead className="bg-slate-50 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="border-b border-slate-200 px-3 py-2.5">O.S.</th>
                <th className="border-b border-slate-200 px-3 py-2.5">
                  Cliente
                </th>
                <th className="border-b border-slate-200 px-3 py-2.5">
                  Entrega
                </th>
                <th className="border-b border-slate-200 px-3 py-2.5">
                  Etapa atual
                </th>
                <th className="border-b border-slate-200 px-3 py-2.5 text-right">
                  Ações
                </th>
              </tr>
            </thead>
            <tbody>
              {ordenadas.map(ordem => {
                const resumo = resumos.get(ordem.id)!;
                const atraso = obterAtraso(ordem, resumo.etapas, hoje);
                const expandida = abertas.has(ordem.id);
                const progresso = resumo.progresso;
                return (
                  <Fragment key={ordem.id}>
                    <tr
                      className={`border-b border-slate-200 transition-colors hover:bg-slate-50/80 ${expandida ? "bg-slate-50/70" : ""}`}
                    >
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => alternar(ordem.id)}
                            aria-expanded={expandida}
                            aria-label={`${expandida ? "Recolher" : "Expandir"} mapa da O.S. ${ordem.osNumero}`}
                            className="flex size-6 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-white hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                          >
                            {expandida ? (
                              <ChevronDown size={15} />
                            ) : (
                              <ChevronRight size={15} />
                            )}
                          </button>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-bold text-slate-900">
                                {ordem.osNumero}
                              </span>
                              {atraso > 0 ? (
                                <Badge
                                  variant="destructive"
                                  className="h-5 whitespace-nowrap px-1.5 text-[9px]"
                                >
                                  Atraso {atraso} dias
                                </Badge>
                              ) : ordem.statusLiberacaoPcp ===
                                "aguardando_revisao" ? (
                                <Badge
                                  variant="outline"
                                  className="h-5 whitespace-nowrap border-amber-300 bg-amber-50 px-1.5 text-[9px] text-amber-800"
                                >
                                  Aguardando revisão
                                </Badge>
                              ) : null}
                            </div>
                            <div className="mt-0.5 text-[9px] text-slate-500">
                              {resumo.concluidas}/{resumo.etapas.length} etapas
                              concluídas
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div
                          className="truncate text-xs font-medium text-slate-800"
                          title={ordem.clienteNome}
                        >
                          {ordem.clienteNome}
                        </div>
                        {ordem.descricaoPedido && (
                          <div
                            className="mt-0.5 truncate text-[10px] text-slate-500"
                            title={ordem.descricaoPedido}
                          >
                            {ordem.descricaoPedido}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="text-xs font-semibold text-slate-800">
                          {formatarData(resumo.prazo.key, {
                            day: "2-digit",
                            month: "2-digit",
                            year: "numeric",
                          })}
                        </div>
                        <div className="mt-0.5 text-[9px] text-slate-500">
                          {resumo.prazo.rotulo}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <span className="truncate text-[11px] font-medium text-slate-700">
                            {resumo.atual.rotulo}
                          </span>
                          <span className="shrink-0 text-[9px] font-semibold text-slate-500">
                            {progresso}%
                          </span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-slate-200">
                          <div
                            className="h-full rounded-full bg-emerald-500 transition-[width]"
                            style={{ width: `${progresso}%` }}
                          />
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center justify-end gap-3">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 gap-1 px-2 text-[10px]"
                            onClick={() => onEditarOrdem(ordem)}
                          >
                            <Pencil size={12} /> Editar
                          </Button>
                          <PCPLinkMubiSys
                            ordemId={ordem.id}
                            osNumero={ordem.osNumero}
                            mubisysOsId={ordem.mubisysOsId}
                            compacto
                          />
                        </div>
                      </td>
                    </tr>
                    {expandida && (
                      <tr className="border-b border-slate-200">
                        <td colSpan={5} className="p-0">
                          <PainelProgresso
                            ordem={ordem}
                            resumo={resumo}
                            onEditarOrdem={onEditarOrdem}
                          />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
              {ordenadas.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-12 text-center text-sm text-slate-500"
                  >
                    {ordens.length === 0
                      ? "Ainda não há O.S. liberadas para exibir no calendário."
                      : "Nenhuma O.S. corresponde à busca."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
