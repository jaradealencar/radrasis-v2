const NOMES_MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

export interface FaturamentoMensalReferencia {
  mes: number;
  ano: number;
  faturamento: number | null;
  origem: string;
}

export function calcularFaturamentoAnualReferencia(
  linhas: FaturamentoMensalReferencia[],
  agora = new Date(),
) {
  const indiceMesAtual = agora.getUTCFullYear() * 12 + agora.getUTCMonth();
  const indiceUltimoMesFechado = indiceMesAtual - 1;
  const indicePrimeiroMes = indiceUltimoMesFechado - 11;
  const porMes = new Map<number, FaturamentoMensalReferencia>();

  for (const linha of linhas) {
    if (!Number.isInteger(linha.mes) || linha.mes < 1 || linha.mes > 12 ||
        !Number.isInteger(linha.ano) || linha.faturamento === null || !Number.isFinite(linha.faturamento) ||
        (linha.faturamento ?? -1) < 0) continue;
    porMes.set(linha.ano * 12 + linha.mes - 1, linha);
  }

  const meses = Array.from({ length: 12 }, (_, offset) => {
    const indiceMes = indicePrimeiroMes + offset;
    const linha = porMes.get(indiceMes);
    const ano = Math.floor(indiceMes / 12);
    const mes = indiceMes - ano * 12 + 1;
    return {
      mes,
      ano,
      faturamento: linha?.faturamento ?? null,
      origem: linha?.origem ?? null,
      periodo: `${NOMES_MESES[mes - 1]}/${ano}`,
    };
  });
  const disponiveis = meses.filter((mes) => mes.faturamento !== null);
  const faltantes = meses.filter((mes) => mes.faturamento === null).map((mes) => mes.periodo);
  const completa = faltantes.length === 0;
  const fontes = [...new Set(disponiveis.map((mes) => mes.origem).filter((origem): origem is string => Boolean(origem)))];
  const primeiro = meses[0];
  const ultimo = meses[meses.length - 1];

  return {
    faturamentoAnual: completa
      ? Math.round((disponiveis.reduce((total, mes) => total + (mes.faturamento ?? 0), 0) + Number.EPSILON) * 100) / 100
      : null,
    mesesEsperados: 12,
    mesesDisponiveis: disponiveis.length,
    mesesFaltantes: faltantes,
    periodo: `${primeiro.periodo} a ${ultimo.periodo}`,
    fonte: fontes.length > 1 ? fontes.join(" + ") : fontes[0] ?? "Painel Financeiro",
  };
}

/**
 * Calcula a média mensal do faturamento oficial do ano de referência,
 * considerando apenas meses já encerrados e com um valor registrado.
 * Meses ausentes não são tratados silenciosamente como faturamento zero.
 */
export function calcularFaturamentoMedioAnoReferencia(
  linhas: FaturamentoMensalReferencia[],
  anoReferencia: number,
  agora = new Date(),
) {
  const anoAtual = agora.getUTCFullYear();
  const ultimoMesFechado = anoReferencia < anoAtual
    ? 12
    : anoReferencia === anoAtual
      ? agora.getUTCMonth()
      : 0;
  type LinhaComFaturamento = Omit<FaturamentoMensalReferencia, "faturamento"> & { faturamento: number };
  const porMes = new Map<number, LinhaComFaturamento>();

  for (const linha of linhas) {
    if (linha.ano !== anoReferencia || !Number.isInteger(linha.mes) || linha.mes < 1 ||
        linha.mes > ultimoMesFechado || linha.faturamento === null ||
        !Number.isFinite(linha.faturamento) || linha.faturamento < 0) continue;
    porMes.set(linha.mes, { ...linha, faturamento: linha.faturamento });
  }

  const disponiveis = [...porMes.values()].sort((a, b) => a.mes - b.mes);
  const soma = disponiveis.reduce((total, linha) => total + linha.faturamento, 0);
  const meses = disponiveis.map((linha) => ({ mes: linha.mes, faturamento: linha.faturamento, origem: linha.origem }));
  const fontes = [...new Set(disponiveis.map((linha) => linha.origem))];
  const periodo = disponiveis.length
    ? `${NOMES_MESES[disponiveis[0]!.mes - 1]} a ${NOMES_MESES[disponiveis[disponiveis.length - 1]!.mes - 1]}/${anoReferencia}`
    : "";

  return {
    ano: anoReferencia,
    faturamentoMedio: disponiveis.length
      ? Math.round((soma / disponiveis.length + Number.EPSILON) * 100) / 100
      : null,
    faturamentoSomado: Math.round((soma + Number.EPSILON) * 100) / 100,
    mesesDisponiveis: disponiveis.length,
    mesesEsperados: ultimoMesFechado,
    mesesFaltantes: Array.from({ length: ultimoMesFechado }, (_, index) => index + 1)
      .filter((mes) => !porMes.has(mes))
      .map((mes) => `${NOMES_MESES[mes - 1]}/${anoReferencia}`),
    periodo,
    fonte: fontes.length > 1 ? fontes.join(" + ") : fontes[0] ?? "Painel Financeiro",
    meses,
  };
}

export function calcularPercentualAdmSobreFaturamento(
  custoMensalAdm: number | null,
  faturamentoAnual: number | null,
) {
  const custoAnualAdm = Number.isFinite(custoMensalAdm) && (custoMensalAdm ?? -1) >= 0
    ? Math.round(((custoMensalAdm ?? 0) * 12 + Number.EPSILON) * 100) / 100
    : null;
  const percentual = custoAnualAdm !== null && Number.isFinite(faturamentoAnual) && (faturamentoAnual ?? 0) > 0
    ? custoAnualAdm / (faturamentoAnual ?? 1) * 100
    : null;
  return { custoAnualAdm, percentual };
}
