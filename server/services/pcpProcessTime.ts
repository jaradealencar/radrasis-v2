import { eq } from "drizzle-orm";
import { estudioConfiguracoes } from "../../drizzle/schema";
import { getDb } from "../db/db";
import {
  ESTUDIO_CONFIGURACAO_ID,
  ehObjetoJson,
} from "./estudioConfigCompartilhada";
import { lerRegistroPrecificacaoCompartilhada } from "./precificacaoCompartilhada";

export type TempoProcessoPrecificacaoPcp = {
  nome: string;
  unidade: string;
  minutosPessoaPorUnidade: number | null;
  trabalhadoresSimultaneos: number;
  capacidadeEquipeFte?: number | null;
  dedicacaoPercentual?: number | null;
  statusTempo:
    "calculado" | "rateio_pendente" | "volume_pendente" | "equipe_pendente";
};

type RegistroJson = Record<string, unknown>;

function objeto(value: unknown): RegistroJson | null {
  return ehObjetoJson(value) ? value : null;
}

function numero(value: unknown): number | null {
  const parsed =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value)
        : NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

function somaMeses(
  meses: unknown,
  campo: string
): { total: number; quantidade: number } {
  if (!Array.isArray(meses)) return { total: 0, quantidade: 0 };
  const valores = meses
    .map(item => numero(objeto(item)?.[campo]))
    .filter((value): value is number => value !== null && value >= 0);
  return {
    total: valores.reduce((total, value) => total + value, 0),
    quantidade: valores.length,
  };
}

function volumeDoProcesso(
  processo: RegistroJson,
  meses: unknown
): { mediaMensal: number | null; total: number | null } {
  const volumes =
    processo.monthlySource === true
      ? somaMeses(meses, "quantity")
      : somaMeses(processo.monthlyVolumes, "quantity");
  const manualMensal =
    processo.volumeReferenceMode === "manualMonthly" &&
    processo.monthlySource !== true;
  if (volumes.quantidade > 0 && !manualMensal) {
    return {
      mediaMensal: volumes.total / volumes.quantidade,
      total: volumes.total,
    };
  }
  const manual = numero(processo.quantity);
  if (manual === null || manual < 0) return { mediaMensal: null, total: null };
  if (!manualMensal && volumes.quantidade === 0) {
    return { mediaMensal: manual, total: manual };
  }
  const quantidadeMeses = Math.max(1, volumes.quantidade);
  return { mediaMensal: manual, total: manual * quantidadeMeses };
}

function centroShare(colaborador: RegistroJson, centroNome: string): number {
  if (!Array.isArray(colaborador.centerAllocations)) return 0;
  const alocacao = colaborador.centerAllocations
    .map(objeto)
    .find(item => item?.centerName === centroNome);
  const share = numero(alocacao?.share);
  return share !== null && share >= 0 && share <= 100 ? share : 0;
}

function equipeFte(
  estado: RegistroJson,
  centro: RegistroJson,
  centroNome: string,
  processoNome: string,
  processo: RegistroJson
): number | null {
  if (!Array.isArray(estado.employees) || estado.employees.length === 0)
    return null;
  if (centro.equalProcessAllocation === true) {
    const fteCentro = estado.employees
      .map(objeto)
      .filter((item): item is RegistroJson => item !== null)
      .filter(item => item.status === "Ativo")
      .reduce((sum, item) => sum + centroShare(item, centroNome) / 100, 0);
    const share = numero(processo.share);
    return share !== null && share >= 0 && share <= 100
      ? (fteCentro * share) / 100
      : null;
  }
  const alvo = JSON.stringify([centroNome, processoNome]);
  let fte = 0;
  let encontrou = false;
  for (const colaboradorValue of estado.employees) {
    const colaborador = objeto(colaboradorValue);
    if (!colaborador || colaborador.status !== "Ativo") continue;
    const shareCentro = centroShare(colaborador, centroNome);
    if (shareCentro <= 0) continue;
    if (Array.isArray(colaborador.assignments)) {
      for (const assignmentValue of colaborador.assignments) {
        const assignment = objeto(assignmentValue);
        const share = numero(assignment?.share);
        if (
          assignment?.target !== alvo ||
          share === null ||
          share <= 0 ||
          share > 100
        )
          continue;
        encontrou = true;
        fte += ((shareCentro / 100) * share) / 100;
      }
    }
  }
  const slots = Array.isArray(processo.workforceSlots)
    ? processo.workforceSlots
    : [];
  const colaboradores = estado.employees
    .map(objeto)
    .filter((item): item is RegistroJson => item !== null);
  for (const slotValue of slots) {
    const slot = objeto(slotValue);
    const share = numero(slot?.share);
    const employeeIds = slot?.employeeIds;
    if (
      share === null ||
      share <= 0 ||
      share > 100 ||
      !Array.isArray(employeeIds)
    )
      continue;
    const candidatos = colaboradores.filter(
      colaborador =>
        colaborador.status === "Ativo" &&
        employeeIds.includes(String(colaborador.id))
    );
    const maiorShareCentro = Math.max(
      0,
      ...candidatos.map(colaborador => centroShare(colaborador, centroNome))
    );
    if (maiorShareCentro <= 0) continue;
    encontrou = true;
    fte += ((maiorShareCentro / 100) * share) / 100;
  }
  return encontrou && fte > 0 ? fte : null;
}

function horasLiquidasPorDia(estado: RegistroJson): number | null {
  const horasSemana = numero(estado.hoursPerWeek);
  const diasSemana = numero(estado.workdaysPerWeek);
  const pausaMinutos = numero(estado.breakMinutes);
  const distancia = numero(estado.travelDistanceM);
  const trajetos = numero(estado.travelLegsPerDay);
  const velocidade = numero(estado.walkingSpeedKmh);
  const outrasPerdas =
    estado.otherLossMinutes == null || estado.otherLossMinutes === ""
      ? 0
      : numero(estado.otherLossMinutes);
  if (
    horasSemana === null ||
    diasSemana === null ||
    diasSemana <= 0 ||
    pausaMinutos === null ||
    distancia === null ||
    trajetos === null ||
    velocidade === null ||
    velocidade <= 0 ||
    outrasPerdas === null
  ) {
    return null;
  }
  const trajetoMinutos =
    (Math.max(0, distancia) * Math.max(0, trajetos) * 60) / (velocidade * 1000);
  return Math.max(
    0,
    horasSemana / diasSemana -
      (pausaMinutos + trajetoMinutos + outrasPerdas) / 60
  );
}

function tempoProcesso(
  estado: RegistroJson,
  centro: RegistroJson,
  processo: RegistroJson,
  horasLiquidasDia: number | null
): TempoProcessoPrecificacaoPcp | null {
  const nome = typeof processo.name === "string" ? processo.name.trim() : "";
  const unidade =
    typeof processo.driver === "string" ? processo.driver.trim() : "unidade";
  if (!nome) return null;
  const workersValue = numero(processo.simultaneousWorkers);
  const trabalhadoresSimultaneos =
    workersValue !== null && workersValue >= 1 ? Math.floor(workersValue) : 1;
  const centerName = typeof centro.name === "string" ? centro.name.trim() : "";
  const workforceGroups = Array.isArray(centro.workforceGroups)
    ? centro.workforceGroups.map(objeto).filter((item): item is RegistroJson => item !== null)
    : [];
  const roster = Array.isArray(estado.employees) && estado.employees.length > 0;
  const dedicacaoPercentual = roster ? 100 : numero(centro.dedication);
  const share = numero(processo.share);
  const equipeCentroFte = workforceGroups.length > 0
    ? workforceGroups.reduce((sum, item) => sum + Math.max(0, numero(item.employees) ?? 0), 0)
    : numero(centro.employees);
  const capacidadeEquipeFte = roster
    ? equipeFte(estado, centro, centerName, nome, processo)
    : equipeCentroFte !== null && share !== null && share >= 0 && share <= 100
      ? equipeCentroFte * share / 100
      : null;
  const lockedMinutes = numero(processo.lockedMinutes);
  const travado =
    processo.locked === true && lockedMinutes !== null && lockedMinutes >= 0;
  if (travado) {
    return {
      nome,
      unidade,
      minutosPessoaPorUnidade: lockedMinutes,
      trabalhadoresSimultaneos,
      capacidadeEquipeFte,
      dedicacaoPercentual,
      statusTempo: "calculado",
    };
  }

  const grupo =
    typeof processo.teamGroup === "string"
      ? workforceGroups.find(item => item.key === processo.teamGroup)
      : undefined;
  if (
    !travado &&
    !roster &&
    (grupo
      ? grupo.allocationPending === true
      : centro.allocationPending === true)
  ) {
    return {
      nome,
      unidade,
      minutosPessoaPorUnidade: null,
      trabalhadoresSimultaneos,
      statusTempo: "rateio_pendente",
    };
  }

  const volume = volumeDoProcesso(processo, estado.months);
  if (volume.total === null || volume.total <= 0) {
    return {
      nome,
      unidade,
      minutosPessoaPorUnidade: null,
      trabalhadoresSimultaneos,
      statusTempo: "volume_pendente",
    };
  }
  if (
    horasLiquidasDia === null ||
    !Array.isArray(estado.months) ||
    estado.months.length === 0
  ) {
    return {
      nome,
      unidade,
      minutosPessoaPorUnidade: null,
      trabalhadoresSimultaneos,
      statusTempo: "equipe_pendente",
    };
  }

  const dedication = dedicacaoPercentual;
  const poolEmployees = roster
    ? equipeFte(estado, centro, centerName, nome, processo)
    : equipeCentroFte;
  if (
    poolEmployees === null ||
    poolEmployees <= 0 ||
    dedication === null ||
    dedication < 0 ||
    dedication > 100
  ) {
    return {
      nome,
      unidade,
      minutosPessoaPorUnidade: null,
      trabalhadoresSimultaneos,
      statusTempo: "equipe_pendente",
    };
  }

  const days = somaMeses(estado.months, "days").total;
  const hours = (days * horasLiquidasDia * poolEmployees * dedication) / 100;
  if (share === null || share < 0 || share > 100) {
    return {
      nome,
      unidade,
      minutosPessoaPorUnidade: null,
      trabalhadoresSimultaneos,
      statusTempo: "rateio_pendente",
    };
  }
  const personMinutes = roster ? hours * 60 : (hours * 60 * share) / 100;
  const minutesPerUnit = personMinutes / volume.total;
  return Number.isFinite(minutesPerUnit) && minutesPerUnit >= 0
    ? {
        nome,
        unidade,
        minutosPessoaPorUnidade: minutesPerUnit,
        trabalhadoresSimultaneos,
        capacidadeEquipeFte,
        dedicacaoPercentual,
        statusTempo: "calculado",
      }
    : {
        nome,
        unidade,
        minutosPessoaPorUnidade: null,
        trabalhadoresSimultaneos,
        statusTempo: "equipe_pendente",
      };
}

export async function listarTemposPrecificacaoParaPcp() {
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível.");
  const [linha] = await db
    .select({ configuracao: estudioConfiguracoes.configuracaoJson })
    .from(estudioConfiguracoes)
    .where(eq(estudioConfiguracoes.id, ESTUDIO_CONFIGURACAO_ID))
    .limit(1);
  const registro = lerRegistroPrecificacaoCompartilhada(linha?.configuracao);
  if (!registro)
    return { configurado: false, horasLiquidasPorDia: null, centros: [] };
  const estado = registro.state;
  const horasLiquidasDia = horasLiquidasPorDia(estado);
  const centros = Array.isArray(estado.centers)
    ? estado.centers.flatMap(centroValue => {
        const centro = objeto(centroValue);
        if (!centro || !Array.isArray(centro.processes)) return [];
        const nome = typeof centro.name === "string" ? centro.name.trim() : "";
        if (!nome) return [];
        const processos = centro.processes.flatMap(processoValue => {
          const processo = objeto(processoValue);
          if (!processo) return [];
          const calculado = tempoProcesso(
            estado,
            centro,
            processo,
            horasLiquidasDia
          );
          return calculado ? [calculado] : [];
        });
        return processos.length ? [{ nome, processos }] : [];
      })
    : [];
  return { configurado: true, horasLiquidasPorDia: horasLiquidasDia, centros };
}
