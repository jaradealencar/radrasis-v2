import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import type { RouterOutputs } from "@/lib/trpc";
import {
  calcularPlanoOrdem,
  dateFromKey,
  formatarDataPcp,
  PCP_STAGES,
  toDateKey,
  toDateKeyPcpTimestamp,
  type PCPOrderPlan,
} from "@/pages/financeiro/pcp-acompanhamento-model";

type OrdemPcp = RouterOutputs["pcp"]["listar"][number];

const COR = {
  marinho: [8, 22, 42] as [number, number, number],
  ciano: [14, 116, 144] as [number, number, number],
  texto: [15, 23, 42] as [number, number, number],
  secundario: [71, 85, 105] as [number, number, number],
  borda: [203, 213, 225] as [number, number, number],
  fundo: [248, 250, 252] as [number, number, number],
  risco: [190, 24, 93] as [number, number, number],
  verde: [4, 120, 87] as [number, number, number],
};

function labelEtapa(key: PCPOrderPlan["gargalo"]): string {
  return PCP_STAGES.find(stage => stage.key === key)?.label ?? "Sem pendência";
}

function formatarFolga(dias: number): string {
  return `${dias > 0 ? "+" : ""}${dias}d úteis`;
}

function ordemParaLinha(ordem: OrdemPcp, plano: PCPOrderPlan): string[] {
  const fontePrazo = plano.fonteDataEntrega === "mubisys" ? "M" : "P";
  return [
    `OS ${ordem.osNumero}`,
    ordem.clienteNome,
    labelEtapa(plano.gargalo),
    `${formatarDataPcp(plano.dataEntregaOs)} ${fontePrazo}`,
    formatarDataPcp(plano.dataPrevistaEntrega),
    formatarFolga(plano.folgaDiasUteis),
  ];
}

export function criarResumoPcpPdf(
  ordens: OrdemPcp[],
  geradoEm = new Date()
): jsPDF {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const larguraPagina = doc.internal.pageSize.getWidth();
  const larguraUtil = larguraPagina - 24;
  const hojeKey = toDateKeyPcpTimestamp(geradoEm);
  const hoje = dateFromKey(hojeKey);
  const liberadas = ordens.filter(
    ordem => ordem.statusLiberacaoPcp === "liberada"
  );
  const aguardandoRevisao = ordens.filter(
    ordem => ordem.statusLiberacaoPcp === "aguardando_revisao"
  ).length;
  const planejadas = liberadas
    .map(ordem => ({ ordem, plano: calcularPlanoOrdem(ordem, hoje) }))
    .filter(
      (item): item is { ordem: OrdemPcp; plano: PCPOrderPlan } =>
        item.plano !== null
    )
    .sort((a, b) => a.plano.folgaDiasUteis - b.plano.folgaDiasUteis);
  const emRisco = planejadas.filter(item => item.plano.emRisco).length;
  const semPrazoMubiSys = liberadas.filter(
    ordem => !ordem.dataEntregaMubiSys
  ).length;
  const etapasVencidas = liberadas.reduce(
    (total, ordem) =>
      total +
      ordem.setores.filter(setor => {
        if (!setor.ativo || setor.status === "concluido") return false;
        const fimPrevisto = toDateKey(setor.dataFimPrevista);
        return (
          setor.status === "atrasado" ||
          (fimPrevisto !== "" && fimPrevisto < hojeKey)
        );
      }).length,
    0
  );
  const etapasBloqueadas = liberadas.reduce(
    (total, ordem) =>
      total +
      ordem.setores.filter(setor => setor.ativo && setor.status === "bloqueado")
        .length,
    0
  );

  doc.setProperties({
    title: "PCP — Resumo executivo de produção",
    subject: "Resumo de ordens, prazos, previsões e etapas do PCP",
    creator: "Radrasys",
  });

  doc.setFillColor(...COR.marinho);
  doc.rect(0, 0, larguraPagina, 39, "F");
  doc.setTextColor(165, 243, 252);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text("RADRASYS  /  PCP", 12, 11);
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(17);
  doc.text("Controle de produção", 12, 22);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text("Resumo executivo de ordens, prazos e pontos de atenção", 12, 30);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(255, 255, 255);
  doc.text("PDF A4  |  1 página", larguraPagina - 12, 11, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Gerado em ${geradoEm.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}`,
    larguraPagina - 12,
    19,
    { align: "right" }
  );
  doc.text("Folga calculada em dias úteis", larguraPagina - 12, 27, {
    align: "right",
  });

  const indicadores = [
    { label: "O.S. ativas", valor: ordens.length, cor: COR.texto },
    { label: "Em produção", valor: liberadas.length, cor: COR.ciano },
    {
      label: "Com risco",
      valor: emRisco,
      cor: emRisco ? COR.risco : COR.verde,
    },
    { label: "Para revisar", valor: aguardandoRevisao, cor: COR.secundario },
  ];
  const gap = 3;
  const cardWidth = (larguraUtil - gap * 3) / 4;
  indicadores.forEach((item, index) => {
    const x = 12 + index * (cardWidth + gap);
    doc.setDrawColor(...COR.borda);
    doc.setFillColor(...COR.fundo);
    doc.roundedRect(x, 46, cardWidth, 25, 2, 2, "FD");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(...COR.secundario);
    doc.text(item.label.toUpperCase(), x + 3, 53);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.setTextColor(...item.cor);
    doc.text(String(item.valor), x + 3, 66);
  });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...COR.texto);
  doc.text("Prioridades de acompanhamento", 12, 81);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...COR.secundario);
  doc.text(
    "O.S. liberadas ordenadas da menor folga para a maior. Prazo: M = MubiSys, P = interno PCP.",
    12,
    85.5
  );

  const limiteLinhas = 8;
  const linhasPrioritarias = planejadas.slice(0, limiteLinhas);
  const corpo = linhasPrioritarias.length
    ? linhasPrioritarias.map(item => ordemParaLinha(item.ordem, item.plano))
    : [["—", "Nenhuma O.S. liberada para o calendário", "—", "—", "—", "—"]];

  autoTable(doc, {
    startY: 89,
    margin: { left: 12, right: 12, top: 12, bottom: 12 },
    head: [["O.S.", "Cliente", "Gargalo", "Prazo*", "Prev. PCP", "Folga"]],
    body: corpo,
    theme: "grid",
    styles: {
      font: "helvetica",
      fontSize: 7,
      cellPadding: { top: 1.6, right: 1.5, bottom: 1.6, left: 1.5 },
      minCellHeight: 7.5,
      overflow: "ellipsize",
      textColor: COR.texto,
      lineColor: COR.borda,
      lineWidth: 0.15,
    },
    headStyles: {
      fillColor: COR.marinho,
      textColor: [255, 255, 255],
      fontStyle: "bold",
    },
    alternateRowStyles: { fillColor: COR.fundo },
    columnStyles: {
      0: { cellWidth: 18, fontStyle: "bold" },
      1: { cellWidth: 44 },
      2: { cellWidth: 39 },
      3: { cellWidth: 29, halign: "center" },
      4: { cellWidth: 29, halign: "center" },
      5: { cellWidth: 27, halign: "center", fontStyle: "bold" },
    },
    didParseCell: data => {
      if (data.section === "body" && data.column.index === 5) {
        const valor = linhasPrioritarias[data.row.index]?.plano.folgaDiasUteis;
        if (valor !== undefined) {
          data.cell.styles.textColor = valor < 0 ? COR.risco : COR.verde;
        }
      }
    },
  });

  const ultimaTabelaY = (doc as jsPDF & { lastAutoTable: { finalY: number } })
    .lastAutoTable.finalY;
  const adicionais = Math.max(0, planejadas.length - limiteLinhas);
  let resumoY = ultimaTabelaY + (adicionais > 0 ? 10 : 7);
  if (adicionais > 0) {
    doc.setFont("helvetica", "italic");
    doc.setFontSize(7);
    doc.setTextColor(...COR.secundario);
    doc.text(
      `+ ${adicionais} O.S. não exibidas no recorte resumido.`,
      12,
      ultimaTabelaY + 5
    );
  }

  doc.setDrawColor(...COR.borda);
  doc.setFillColor(...COR.fundo);
  doc.roundedRect(12, resumoY, larguraUtil, 36, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(...COR.texto);
  doc.text("Sinais de execução", 16, resumoY + 6);

  const sinais = [
    {
      label: "Etapas vencidas",
      valor: etapasVencidas,
      cor: etapasVencidas ? COR.risco : COR.verde,
    },
    {
      label: "Etapas bloqueadas",
      valor: etapasBloqueadas,
      cor: etapasBloqueadas ? COR.secundario : COR.verde,
    },
    {
      label: "Sem prazo MubiSys",
      valor: semPrazoMubiSys,
      cor: semPrazoMubiSys
        ? ([180, 83, 9] as [number, number, number])
        : COR.verde,
    },
  ];
  const colunaSinal = larguraUtil / sinais.length;
  sinais.forEach((sinal, index) => {
    const x = 16 + index * colunaSinal;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.setTextColor(...sinal.cor);
    doc.text(String(sinal.valor), x, resumoY + 17);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(...COR.secundario);
    doc.text(sinal.label, x, resumoY + 23);
  });
  doc.setFontSize(6.8);
  doc.setTextColor(...COR.secundario);
  doc.text(
    "Etapa vencida = meta interna anterior a hoje e etapa ainda aberta.",
    16,
    resumoY + 31
  );

  const rodapeY = 282;
  doc.setDrawColor(...COR.borda);
  doc.line(12, rodapeY - 5, larguraPagina - 12, rodapeY - 5);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  doc.setTextColor(...COR.secundario);
  doc.text(
    "Prazo MubiSys é a referência quando disponível; sem essa data, o PCP usa o prazo interno.",
    12,
    rodapeY
  );
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...COR.ciano);
  doc.text("1 / 1", larguraPagina - 12, rodapeY, { align: "right" });

  return doc;
}

export function exportarResumoPcpPdf(
  ordens: OrdemPcp[],
  geradoEm = new Date()
): void {
  const doc = criarResumoPcpPdf(ordens, geradoEm);
  const arquivoData = toDateKeyPcpTimestamp(geradoEm) || toDateKey(geradoEm);
  doc.save(`pcp-resumo-${arquivoData}.pdf`);
}
