export type PCPStatusSetor =
  "nao_iniciado" | "em_andamento" | "concluido" | "atrasado" | "bloqueado";

export const PCP_STAGES = [
  {
    key: "projeto",
    label: "Projeto",
    days: 1,
    dependencies: [],
    required: true,
  },
  {
    key: "corte_laser",
    label: "Corte laser",
    days: 1,
    dependencies: ["projeto"],
  },
  {
    key: "corte_router",
    label: "Corte router",
    days: 1,
    dependencies: ["projeto"],
  },
  {
    key: "corte_laser_co2",
    label: "Corte laser CO₂",
    days: 1,
    dependencies: ["projeto"],
  },
  {
    key: "impressao_adesivo",
    label: "Impressão de adesivo",
    days: 1,
    dependencies: ["projeto"],
  },
  {
    key: "impressao_gabarito",
    label: "Impressão de gabarito",
    days: 1,
    dependencies: ["projeto"],
  },
  {
    key: "dobra_perfil",
    label: "Dobra de perfil",
    days: 1,
    dependencies: ["projeto"],
  },
  {
    key: "solda",
    label: "Solda",
    days: 1,
    dependencies: ["dobra_perfil", "corte_laser"],
  },
  {
    key: "pintura",
    label: "Pintura",
    days: 2,
    dependencies: ["solda", "dobra_perfil"],
  },
  {
    key: "montagem",
    label: "Montagem",
    days: 2,
    dependencies: [
      "projeto",
      "corte_laser",
      "corte_router",
      "corte_laser_co2",
      "impressao_adesivo",
      "impressao_gabarito",
      "dobra_perfil",
      "solda",
      "pintura",
    ],
  },
  {
    key: "expedicao",
    label: "Expedição / despacho",
    days: 2,
    dependencies: ["montagem"],
    required: true,
  },
] as const;

export type PCPStageKey = (typeof PCP_STAGES)[number]["key"];
export const PCP_ALL_STAGE_KEYS = [
  ...PCP_STAGES.map(stage => stage.key),
  "impressao_3d",
] as const;

export interface PCPSetorLike {
  id: number;
  setorNome: string;
  colaboradorNome?: string | null;
  ativo: boolean;
  status: PCPStatusSetor;
  diasAlocados: number;
  dataInicio: Date | string | null;
  dataFim: Date | string | null;
  dataFimPrevista: Date | string;
  dependeDe?: string | null;
}

export interface PCPOrdemLike {
  id: number;
  osNumero: string;
  clienteNome: string;
  descricaoPedido?: string | null;
  dataEntrada: Date | string;
  dataPrazo: Date | string;
  dataEntregaMubiSys?: Date | string | null;
  dataFaturamento?: Date | string | null;
  despachoStatus?: string | null;
  despachadoEm?: Date | string | null;
  diasUteisAtrasoEntrega?: number | null;
  setores: PCPSetorLike[];
}

export type PCPStatusVisual =
  "concluido" | "bloqueado" | "em_andamento" | "risco" | "liberado";

export interface PCPStagePlan {
  key: PCPStageKey;
  label: string;
  status: PCPStatusSetor;
  visualStatus: PCPStatusVisual;
  active: boolean;
  blockedBy: PCPStageKey[];
  metaInterna: Date;
  previsaoAtual: Date;
  conclusaoReal: Date | null;
  diasAtraso: number;
  durationDays: number;
}

export interface PCPOrderPlan {
  ordemId: number;
  dataEntregaOs: Date;
  fonteDataEntrega: "mubisys" | "pcp";
  dataPrevistaEntrega: Date;
  folgaDiasUteis: number;
  emRisco: boolean;
  gargalo: PCPStageKey | null;
  etapas: PCPStagePlan[];
}

function dateOnly(value: Date): Date {
  return new Date(
    Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate())
  );
}

export function toDateKey(value: Date | string | null | undefined): string {
  if (value instanceof Date)
    return Number.isFinite(value.getTime())
      ? value.toISOString().slice(0, 10)
      : "";
  if (typeof value !== "string") return "";
  const match = value.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime())
    ? parsed.toISOString().slice(0, 10)
    : "";
}

export function toDateKeyPcpTimestamp(
  value: Date | string | null | undefined
): string {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Campo_Grande",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: string) =>
    parts.find(item => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export interface PCPDailyTask {
  ordem: PCPOrdemLike;
  setor: PCPSetorLike;
}

export function listarAfazeresDoSetor(
  ordens: PCPOrdemLike[],
  setorNome: PCPStageKey,
  data: string
): PCPDailyTask[] {
  const dataSelecionada = toDateKey(data);
  if (!dataSelecionada) return [];

  const ordensUnicas = new Map<string, PCPOrdemLike>();
  for (const ordem of ordens) {
    const numero = String(ordem.osNumero ?? "").trim();
    const chave = /^\d+$/.test(numero)
      ? numero.replace(/^0+(?=\d)/, "")
      : numero.toLocaleUpperCase("pt-BR");
    if (chave && !ordensUnicas.has(chave)) ordensUnicas.set(chave, ordem);
  }

  return [...ordensUnicas.values()]
    .flatMap((ordem): PCPDailyTask[] => {
      const setor = ordem.setores.find(item => item.setorNome === setorNome);
      if (!setor || !setor.ativo || setor.status === "concluido") return [];
      if (setorNome === "expedicao" && ordem.despachoStatus === "despachado")
        return [];

      const dataInicio = toDateKey(setor.dataInicio);
      const dataFim = toDateKey(setor.dataFimPrevista);
      const estaAgendado =
        setorNome === "expedicao"
          ? dataFim === dataSelecionada
          : Boolean(
              dataInicio &&
              dataFim &&
              dataInicio <= dataSelecionada &&
              dataSelecionada <= dataFim
            );
      return estaAgendado ? [{ ordem, setor }] : [];
    })
    .sort((a, b) =>
      a.ordem.osNumero.localeCompare(b.ordem.osNumero, "pt-BR", {
        numeric: true,
      })
    );
}

export function dateFromKey(key: string): Date {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function pascoaUtc(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

const feriadosPcpPorAno = new Map<number, Set<string>>();

function feriadosPcpDoAno(year: number): Set<string> {
  const cached = feriadosPcpPorAno.get(year);
  if (cached) return cached;
  const pascoa = pascoaUtc(year);
  const key = (date: Date) => date.toISOString().slice(0, 10);
  const fixed = [
    [1, 1],
    [4, 21],
    [5, 1],
    [9, 7],
    [10, 12],
    [11, 2],
    [11, 15],
    [11, 20],
    [12, 25],
  ];
  const holidays = new Set(
    fixed.map(([month, day]) =>
      new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10)
    )
  );
  const carnival = new Date(pascoa);
  carnival.setUTCDate(carnival.getUTCDate() - 47);
  const corpusChristi = new Date(pascoa);
  corpusChristi.setUTCDate(corpusChristi.getUTCDate() + 60);
  holidays.add(key(carnival));
  holidays.add(key(corpusChristi));
  feriadosPcpPorAno.set(year, holidays);
  return holidays;
}

export function isBusinessDay(date: Date): boolean {
  const day = date.getUTCDay();
  if (day === 0 || day === 6) return false;
  return !feriadosPcpDoAno(date.getUTCFullYear()).has(
    date.toISOString().slice(0, 10)
  );
}

export function normalizeBusinessDay(date: Date, direction: 1 | -1 = 1): Date {
  const result = dateOnly(date);
  while (!isBusinessDay(result))
    result.setUTCDate(result.getUTCDate() + direction);
  return result;
}

export function addBusinessDays(start: Date, amount: number): Date {
  const result = dateOnly(start);
  const direction = amount < 0 ? -1 : 1;
  let remaining = Math.abs(Math.trunc(amount));
  while (remaining > 0) {
    result.setUTCDate(result.getUTCDate() + direction);
    if (isBusinessDay(result)) remaining -= 1;
  }
  return result;
}

export function businessDaysBetween(start: Date, end: Date): number {
  const from = dateOnly(start);
  const to = dateOnly(end);
  const toKey = to.toISOString().slice(0, 10);
  if (from.toISOString().slice(0, 10) === toKey) return 0;
  const direction = to > from ? 1 : -1;
  let count = 0;
  while (from.toISOString().slice(0, 10) !== toKey) {
    from.setUTCDate(from.getUTCDate() + direction);
    if (isBusinessDay(from)) count += direction;
    if (Math.abs(count) > 3700) break;
  }
  return count;
}

function parseDate(value: Date | string | null | undefined): Date | null {
  const key = toDateKey(value);
  if (!key) return null;
  const parsed = dateFromKey(key);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

function minDate(dates: Date[]): Date | null {
  return dates.length
    ? dates.reduce((minimum, current) =>
        current < minimum ? current : minimum
      )
    : null;
}

function maxDate(dates: Date[]): Date | null {
  return dates.length
    ? dates.reduce((maximum, current) =>
        current > maximum ? current : maximum
      )
    : null;
}

export function calcularPlanoOrdem(
  ordem: PCPOrdemLike,
  hoje = new Date()
): PCPOrderPlan | null {
  const dataEntregaMubiSys = parseDate(ordem.dataEntregaMubiSys);
  const dataEntregaOsRaw = dataEntregaMubiSys ?? parseDate(ordem.dataPrazo);
  const fonteDataEntrega = dataEntregaMubiSys ? "mubisys" : "pcp";
  if (!dataEntregaOsRaw) return null;
  const dataEntregaOs = normalizeBusinessDay(dataEntregaOsRaw, -1);
  const hojeUtil = normalizeBusinessDay(hoje, 1);
  const existentes = new Map(
    ordem.setores.map(setor => [setor.setorNome, setor])
  );
  const ativos = PCP_STAGES.filter(
    stage =>
      stage.key === "projeto" ||
      stage.key === "expedicao" ||
      existentes.get(stage.key)?.ativo === true
  );
  const ativosKeys = new Set(ativos.map(stage => stage.key));
  const targets = new Map<PCPStageKey, Date>();
  const starts = new Map<PCPStageKey, Date>();

  for (const stage of [...ativos].reverse()) {
    const sucessores = ativos.filter(candidate =>
      candidate.dependencies.some(dependency => dependency === stage.key)
    );
    const limites = sucessores
      .map(successor => starts.get(successor.key))
      .filter((start): start is Date => Boolean(start))
      .map(start => normalizeBusinessDay(addBusinessDays(start, -1), -1));
    const finalLimite = minDate(limites) ?? dataEntregaOs;
    const fim = finalLimite < dataEntregaOs ? finalLimite : dataEntregaOs;
    targets.set(stage.key, fim);
    starts.set(
      stage.key,
      normalizeBusinessDay(addBusinessDays(fim, -(stage.days - 1)), -1)
    );
  }

  const previsoes = new Map<PCPStageKey, Date>();
  const etapas = ativos.map((stage): PCPStagePlan => {
    const existente = existentes.get(stage.key);
    const status = existente?.status ?? "nao_iniciado";
    const dependenciasAtivas = stage.dependencies.filter(dependency =>
      ativosKeys.has(dependency)
    ) as PCPStageKey[];
    const blockedBy = dependenciasAtivas.filter(
      dependency => existentes.get(dependency)?.status !== "concluido"
    );
    const depsPrevistas = dependenciasAtivas
      .map(dependency => previsoes.get(dependency))
      .filter((date): date is Date => Boolean(date))
      .map(date => addBusinessDays(date, 1));
    const liberacao = maxDate([hojeUtil, ...depsPrevistas]) ?? hojeUtil;
    const inicioReal = parseDate(existente?.dataInicio);
    const inicioFuturo =
      inicioReal && inicioReal > liberacao ? inicioReal : liberacao;
    const conclusaoReal =
      status === "concluido" ? parseDate(existente?.dataFim) : null;
    const inicioRegistrado = parseDate(existente?.dataInicio);
    const diasDecorridos =
      status === "em_andamento" && inicioRegistrado
        ? Math.max(0, businessDaysBetween(inicioRegistrado, hojeUtil))
        : 0;
    const diasRestantes =
      status === "em_andamento"
        ? Math.max(1, stage.days - diasDecorridos)
        : stage.days;
    const previsaoAtual =
      conclusaoReal ??
      normalizeBusinessDay(addBusinessDays(inicioFuturo, diasRestantes - 1), 1);
    previsoes.set(stage.key, previsaoAtual);

    const metaInterna = targets.get(stage.key) ?? dataEntregaOs;
    const diasAtraso = conclusaoReal
      ? Math.max(0, businessDaysBetween(metaInterna, conclusaoReal))
      : 0;
    return {
      key: stage.key,
      label: stage.label,
      status,
      active: true,
      blockedBy,
      metaInterna,
      previsaoAtual,
      conclusaoReal,
      diasAtraso,
      durationDays: stage.days,
      visualStatus:
        status === "concluido"
          ? "concluido"
          : blockedBy.length > 0
            ? "bloqueado"
            : status === "em_andamento"
              ? "em_andamento"
              : status === "atrasado" || metaInterna < hojeUtil
                ? "risco"
                : "liberado",
    };
  });

  const dataPrevistaEntrega = previsoes.get("expedicao") ?? dataEntregaOs;
  const folgaDiasUteis = businessDaysBetween(
    dataPrevistaEntrega,
    dataEntregaOs
  );
  const gargalo =
    etapas
      .filter(etapa => etapa.status !== "concluido")
      .reduce<PCPStagePlan | null>(
        (current, etapa) =>
          !current || etapa.previsaoAtual > current.previsaoAtual
            ? etapa
            : current,
        null
      )?.key ?? null;
  const emRisco = folgaDiasUteis < 0;

  if (emRisco) {
    for (const etapa of etapas) {
      if (etapa.status !== "concluido" && etapa.visualStatus === "liberado")
        etapa.visualStatus = "risco";
    }
  }

  return {
    ordemId: ordem.id,
    dataEntregaOs,
    fonteDataEntrega,
    dataPrevistaEntrega,
    folgaDiasUteis,
    emRisco,
    gargalo,
    etapas,
  };
}

export function formatarDataPcp(
  value: Date | string | null | undefined
): string {
  const parsed = parseDate(value);
  if (!parsed) return "Sem data";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    timeZone: "UTC",
  }).format(parsed);
}

export function inicioPeriodo(
  periodo: "hoje" | "7dias" | "30dias" | "mes",
  hoje = new Date()
): Date {
  const hojeData = dateOnly(hoje);
  if (periodo === "mes")
    return new Date(
      Date.UTC(hojeData.getUTCFullYear(), hojeData.getUTCMonth(), 1)
    );
  const dias = periodo === "hoje" ? 0 : periodo === "7dias" ? 6 : 29;
  const inicio = new Date(hojeData);
  inicio.setUTCDate(inicio.getUTCDate() - dias);
  return inicio;
}
