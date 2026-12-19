import { useState } from "react";
import { AlertTriangle, Landmark, RefreshCw } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";

const MESES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

function moeda(valor: number) {
  return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function ListaValores({
  titulo,
  linhas,
  vazio,
}: {
  titulo: string;
  linhas: Array<{ nome: string; valor: number }>;
  vazio: string;
}) {
  return (
    <section className="rounded-lg border border-slate-200 p-3">
      <h4 className="text-xs font-semibold text-slate-700">{titulo}</h4>
      {linhas.length === 0 ? (
        <p className="mt-2 text-xs text-slate-500">{vazio}</p>
      ) : (
        <div className="mt-2 space-y-1.5">
          {linhas.slice(0, 8).map(linha => (
            <div key={linha.nome} className="flex justify-between gap-3 text-xs">
              <span className="min-w-0 truncate text-slate-600" title={linha.nome}>{linha.nome}</span>
              <strong className="shrink-0 font-mono text-slate-800">{moeda(linha.valor)}</strong>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export default function CaixaMubiSysMes({
  ano,
  mesInicial,
}: {
  ano: number;
  mesInicial: number;
}) {
  const [mes, setMes] = useState(mesInicial);
  const { data, isLoading, isError, refetch, isFetching } = trpc.financeiro.getMubisysCaixaMes.useQuery(
    { ano, mes },
    { staleTime: 30 * 60 * 1000, retry: 1 },
  );

  return (
    <Card className="border-slate-200 shadow-sm">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle className="flex items-center gap-2 text-sm text-slate-800">
            <Landmark size={16} className="text-blue-700" />
            Caixa e classificação do MubiSys
          </CardTitle>
          <div className="flex items-center gap-2">
            <label htmlFor="mubisys-caixa-mes" className="text-xs text-slate-500">Mês</label>
            <select
              id="mubisys-caixa-mes"
              value={mes}
              onChange={event => setMes(Number(event.target.value))}
              className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm text-slate-700"
            >
              {MESES.map((nome, index) => <option key={nome} value={index + 1}>{nome}</option>)}
            </select>
            <button
              type="button"
              onClick={() => refetch()}
              disabled={isFetching}
              aria-label="Atualizar consulta do MubiSys"
              className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-300 text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw size={14} className={isFetching ? "animate-spin" : ""} />
            </button>
          </div>
        </div>
        <p className="text-xs leading-relaxed text-slate-500">
          Contas a pagar e receber filtradas pelas baixas do período. Isso mostra o caixa lançado no ERP; não substitui faturamento por competência, conciliação bancária ou rateio gerencial.
        </p>
      </CardHeader>
      <CardContent className="space-y-3 pt-0">
        {isLoading ? (
          <div className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-4 text-sm text-slate-500">
            <RefreshCw size={15} className="animate-spin" /> Consultando {MESES[mes - 1]} de {ano} no MubiSys...
          </div>
        ) : isError ? (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-900">
            <span className="flex items-center gap-2"><AlertTriangle size={15} /> Não foi possível consultar esse mês no MubiSys.</span>
            <button type="button" onClick={() => refetch()} className="font-semibold underline">Tentar novamente</button>
          </div>
        ) : data ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg bg-emerald-50 px-3 py-2.5">
                <div className="text-xs text-emerald-800">Baixas recebidas com data em {MESES[mes - 1]}</div>
                <strong className="mt-0.5 block text-base text-emerald-950">{moeda(data.recebimentos.baixasNoPeriodo)}</strong>
                <span className="text-[11px] text-emerald-800">{data.recebimentos.eventosNoPeriodo} eventos · {data.recebimentos.lancamentos} lançamentos consultados</span>
                {Math.abs(data.recebimentos.valorLancamentos - data.recebimentos.baixasNoPeriodo) >= 0.01 && (
                  <span className="mt-1 block text-[11px] text-emerald-900">Soma nos títulos retornados: {moeda(data.recebimentos.valorLancamentos)}</span>
                )}
              </div>
              <div className="rounded-lg bg-rose-50 px-3 py-2.5">
                <div className="text-xs text-rose-800">Baixas pagas com data em {MESES[mes - 1]}</div>
                <strong className="mt-0.5 block text-base text-rose-950">{moeda(data.pagamentos.baixasNoPeriodo)}</strong>
                <span className="text-[11px] text-rose-800">{data.pagamentos.eventosNoPeriodo} eventos · {data.pagamentos.lancamentos} lançamentos consultados</span>
                {Math.abs(data.pagamentos.valorLancamentos - data.pagamentos.baixasNoPeriodo) >= 0.01 && (
                  <span className="mt-1 block text-[11px] text-rose-900">Soma nos títulos retornados: {moeda(data.pagamentos.valorLancamentos)}</span>
                )}
              </div>
            </div>

            <div className="grid gap-3 lg:grid-cols-2">
              <ListaValores
                titulo="Despesas por centro indicado no MubiSys"
                linhas={data.pagamentos.centros}
                vazio="Sem pagamentos classificados por centro neste mês."
              />
              <ListaValores
                titulo="Entradas por tipo indicado no MubiSys"
                linhas={data.recebimentos.tipos}
                vazio="Sem recebimentos classificados por tipo neste mês."
              />
            </div>

            {(data.recebimentos.lancamentosSemDetalheDeBaixa > 0
              || data.pagamentos.lancamentosSemDetalheDeBaixa > 0
              || data.recebimentos.centrosSemClassificacao > 0
              || data.pagamentos.centrosSemClassificacao > 0
              || data.recebimentos.planosSemClassificacao > 0
              || data.pagamentos.planosSemClassificacao > 0) && (
              <div className="rounded-md border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] leading-relaxed text-amber-900">
                Conferir classificação no ERP: recebimentos sem baixa detalhada {data.recebimentos.lancamentosSemDetalheDeBaixa}, pagamentos sem baixa detalhada {data.pagamentos.lancamentosSemDetalheDeBaixa}, centros sem classificação {data.recebimentos.centrosSemClassificacao + data.pagamentos.centrosSemClassificacao}, planos de contas sem classificação {data.recebimentos.planosSemClassificacao + data.pagamentos.planosSemClassificacao}.
              </div>
            )}

            <p className="text-[11px] leading-relaxed text-slate-500">
              Diferenças entre a soma dos títulos e as baixas do mês podem ocorrer quando um título tem parcelas em datas distintas. O centro segue a classificação registrada no MubiSys e pode não refletir os ajustes ou rateios do fechamento. Consulta atualizada em {new Date(data.consultadoEm).toLocaleString("pt-BR")}.
            </p>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
