import { z } from "zod";
import {
  ESTUDIO_CONFIGURACAO_CHAVE_PRECIFICACAO,
  ehObjetoJson,
} from "./estudioConfigCompartilhada";

export const CHAVE_PRECIFICACAO_COMPARTILHADA =
  ESTUDIO_CONFIGURACAO_CHAVE_PRECIFICACAO;

export const registroPrecificacaoCompartilhadaSchema = z
  .object({
    schemaVersion: z.literal(1),
    state: z.record(z.string(), z.unknown()),
    createdBy: z.string().min(1),
    updatedBy: z.string().min(1),
    sharedWith: z.array(z.string()),
    revision: z.number().int().positive(),
    updatedAt: z.string().datetime(),
  })
  .strict();

export type RegistroPrecificacaoCompartilhada = z.infer<
  typeof registroPrecificacaoCompartilhadaSchema
>;

export type ColaboradorPrecificacao = { id: string; nome: string };

/** Retorna somente identidade e nome dos colaboradores ativos, sem dados salariais. */
export function listarColaboradoresAtivosPrecificacao(
  estado: Record<string, unknown> | null | undefined
): ColaboradorPrecificacao[] {
  if (!estado || !Array.isArray(estado.employees)) return [];
  return estado.employees
    .flatMap(colaborador => {
      if (!ehObjetoJson(colaborador) || colaborador.status !== "Ativo") return [];
      const id = typeof colaborador.id === "string" ? colaborador.id.trim() : "";
      const nome = typeof colaborador.name === "string" ? colaborador.name.trim() : "";
      return id && nome ? [{ id, nome }] : [];
    })
    .sort((left, right) => left.nome.localeCompare(right.nome, "pt-BR"));
}

const CAMPOS_REMUNERACAO_RESTRITOS = [
  "monthlyRemuneration",
  "monthlyOffBookPay",
  "monthlyCostAllowance",
  "monthlyBenefits",
  "monthlyEmployerCharges",
  "fgtsRate",
  "severanceFineProvisionRate",
  "monthlyNoticeProvision",
  "monthlyCompanyCosts",
  "monthlyRiskReserve",
  "thirteenthAccruedMonths",
  "vacationAccruedMonths",
  "fgtsAccumulatedBalance",
  "otherLiability",
  "pjAnnualBenefitsEligible",
  "pjAnnualProbabilityPercent",
  "monthlyCostAllowanceNature",
  "offBookPayNature",
] as const;

export function usuarioTemRemuneracaoRestrita(usuario: {
  name: string;
  email: string;
}): boolean {
  const nome = usuario.name.trim().toLocaleLowerCase("pt-BR");
  const email = usuario.email.trim().toLocaleLowerCase("en-US");
  return nome === "lucas.cardoso" || email.startsWith("lucascardoso");
}

/** Remove valores salariais e custos agregados de mão de obra da resposta ao Lucas. */
export function ocultarRemuneracaoNoEstado(
  estado: Record<string, unknown>
): Record<string, unknown> {
  const oculto: Record<string, unknown> = { ...estado };
  if (Array.isArray(estado.employees)) {
    oculto.employees = estado.employees.map(colaborador => {
      if (!ehObjetoJson(colaborador)) return colaborador;
      const copia = { ...colaborador };
      for (const campo of CAMPOS_REMUNERACAO_RESTRITOS) delete copia[campo];
      return copia;
    });
  }
  if (Array.isArray(estado.centers)) {
    oculto.centers = estado.centers.map(centro => {
      if (!ehObjetoJson(centro)) return centro;
      const copia = { ...centro };
      delete copia.monthlyCost;
      return copia;
    });
  }
  if (ehObjetoJson(estado.expedition)) {
    const expedicao = { ...estado.expedition };
    delete expedicao.monthlyTeamCost;
    delete expedicao.monthlyCost;
    oculto.expedition = expedicao;
  }
  return oculto;
}

/** Reaplica os valores financeiros armazenados, ignorando qualquer valor enviado pelo Lucas. */
export function preservarRemuneracaoArmazenada(
  estadoRecebido: Record<string, unknown>,
  estadoArmazenado: Record<string, unknown>
): Record<string, unknown> | null {
  const colaboradoresSalvos = Array.isArray(estadoArmazenado.employees)
    ? estadoArmazenado.employees.filter(ehObjetoJson)
    : [];
  const colaboradoresRecebidos = Array.isArray(estadoRecebido.employees)
    ? estadoRecebido.employees
    : null;
  if (!colaboradoresRecebidos) return null;

  const idsRecebidos = new Set(
    colaboradoresRecebidos
      .filter(ehObjetoJson)
      .map(colaborador => String(colaborador.id ?? ""))
  );
  if (
    colaboradoresSalvos.some(colaborador =>
      !idsRecebidos.has(String(colaborador.id ?? ""))
    )
  ) {
    return null;
  }

  const salvosPorId = new Map(
    colaboradoresSalvos.map(colaborador => [
      String(colaborador.id ?? ""),
      colaborador,
    ])
  );
  const estado: Record<string, unknown> = { ...estadoRecebido };
  estado.employees = colaboradoresRecebidos.map(colaborador => {
    if (!ehObjetoJson(colaborador)) return colaborador;
    const copia = { ...colaborador };
    const salvo = salvosPorId.get(String(colaborador.id ?? ""));
    for (const campo of CAMPOS_REMUNERACAO_RESTRITOS) {
      delete copia[campo];
      if (salvo && Object.hasOwn(salvo, campo)) copia[campo] = salvo[campo];
    }
    return copia;
  });

  const centrosSalvos = Array.isArray(estadoArmazenado.centers)
    ? estadoArmazenado.centers
    : [];
  if (Array.isArray(estadoRecebido.centers)) {
    estado.centers = estadoRecebido.centers.map((centro, index) => {
      if (!ehObjetoJson(centro)) return centro;
      const porNome = centrosSalvos.find(
        salvo => ehObjetoJson(salvo) && salvo.name === centro.name
      );
      const salvo = ehObjetoJson(porNome) ? porNome : centrosSalvos[index];
      const copia = { ...centro };
      delete copia.monthlyCost;
      if (ehObjetoJson(salvo) && Object.hasOwn(salvo, "monthlyCost")) {
        copia.monthlyCost = salvo.monthlyCost;
      }
      return copia;
    });
  }

  if (ehObjetoJson(estadoRecebido.expedition)) {
    const expedicaoRecebida = { ...estadoRecebido.expedition };
    const expedicaoSalva = ehObjetoJson(estadoArmazenado.expedition)
      ? estadoArmazenado.expedition
      : null;
    delete expedicaoRecebida.monthlyTeamCost;
    delete expedicaoRecebida.monthlyCost;
    for (const campo of ["monthlyTeamCost", "monthlyCost"] as const) {
      if (expedicaoSalva && Object.hasOwn(expedicaoSalva, campo)) {
        expedicaoRecebida[campo] = expedicaoSalva[campo];
      }
    }
    estado.expedition = expedicaoRecebida;
  }
  return estado;
}

/** Garante que os custos operacionais e as duas provisões componham o custo rateado. */
export function incluirCustosTrabalhistasNoRateio(
  estadoRecebido: Record<string, unknown>
): Record<string, unknown> {
  const versaoAtual = Number(estadoRecebido.modelVersion);
  const estado: Record<string, unknown> = {
    ...estadoRecebido,
    modelVersion:
      Number.isSafeInteger(versaoAtual) && versaoAtual > 35 ? versaoAtual : 35,
    workforcePolicy: {
      ...(ehObjetoJson(estadoRecebido.workforcePolicy)
        ? estadoRecebido.workforcePolicy
        : {}),
      includeContingencyInPricing: true,
    },
  };
  if (Array.isArray(estadoRecebido.centers)) {
    estado.centers = estadoRecebido.centers.map(centro =>
      ehObjetoJson(centro)
        ? {
            ...centro,
            employeeExpenseBasis: "total",
            employeeLiabilityBasis: "total",
          }
        : centro
    );
  }
  return estado;
}

export function lerRegistroPrecificacaoCompartilhada(
  configuracao: unknown
): RegistroPrecificacaoCompartilhada | null {
  if (
    !configuracao ||
    typeof configuracao !== "object" ||
    Array.isArray(configuracao)
  )
    return null;
  const salvo = (configuracao as Record<string, unknown>)[
    CHAVE_PRECIFICACAO_COMPARTILHADA
  ];
  const validado = registroPrecificacaoCompartilhadaSchema.safeParse(salvo);
  return validado.success ? validado.data : null;
}
