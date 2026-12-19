import { AlertTriangle, FileText, Landmark } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const osPorMes = [
  { mes: "Jan", valor: 202_987 },
  { mes: "Fev", valor: 363_304 },
  { mes: "Mar", valor: 451_572 },
  { mes: "Abr", valor: 373_441 },
  { mes: "Mai", valor: 369_666 },
  { mes: "Jun", valor: 413_287 },
  { mes: "Jul", valor: 316_387 },
  { mes: "Ago", valor: 346_870 },
  { mes: "Set", valor: 419_028 },
  { mes: "Out", valor: 481_617 },
  { mes: "Nov", valor: 444_224 },
];

const centrosContasPagas = [
  ["Corte Router", 9_018.02],
  ["Corte Fibra", 32_276.45],
  ["Corte CO₂", 19_662.22],
  ["Dobra e Vinco", 6_711.24],
  ["Solda", 86_920.38],
  ["Montagem e Elétrica", 23_727.9],
  ["Pintura", 17_883.37],
  ["Expedição Física e Embalagem", 16_311.95],
  ["Supervisão Industrial", 20_000.39],
  ["Logística e Transportes", 19_934.44],
  ["Comercial", 18_636.53],
  ["Marketing", 11_321.82],
  ["Projetos", 8_306.61],
  ["Diretoria e Gestão", 34_163.83],
  ["Administrativo", 72_064.98],
  ["Contabilidade e Fiscal", 45_622.11],
  ["Almoxarifado e Suprimentos", 5_322.63],
  ["Compartilhado/Rateio", 14_231.8],
  ["Produção Industrial (geral)", 11_833.18],
  ["Sem centro de custo", 9_374.6],
] as const;

export const fechamentoNovembroDre = {
  id: -202611,
  ano: 2026,
  mes: 11,
  receitaOperacionalBruta: 419_152.54,
  receitaFinanceira: 50,
  receitaNaoOperacional: 34_484.23,
  totalEntradas: 453_686.77,
  impostosVendas: 25_428.45,
  despesaVariavel: 109_688.22,
  despesaOperacional: 168_265.07,
  materiaPrima: null,
  gastosGeraisFabricacao: null,
  despesasPessoal: 124_961.54,
  despesasFixas: 30_100.71,
  despesasFinanceiras: 774.5,
  despesasNaoOperacionais: 27_403.17,
  totalSaidas: 486_621.66,
  receitaBrutaOperacional: 393_724.09,
  lucroBruto: 115_770.8,
  lucroOperacional: -40_015.95,
  lucroLiquido: -32_934.89,
  valorPedidos: null,
  resultadoEfetivo: null,
  margemResultadoEfetivo: null,
  percMateriaPrima: null,
  percFixoRateado: null,
  percTributos: null,
  percComissaoInterna: null,
  percDescontos: null,
  createdAt: new Date("2026-12-19T00:00:00.000Z"),
  updatedAt: new Date("2026-12-19T00:00:00.000Z"),
};

const mediaOsJanNov =
  osPorMes.reduce((soma, linha) => soma + linha.valor, 0) / osPorMes.length;
const baseLiquidaNovembro = 444_224 * 0.87;
const baseMediaLiquida = mediaOsJanNov * 0.87;

function moeda(valor: number) {
  return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function percentual(valor: number) {
  return `${valor.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}

function Indicador({
  titulo,
  valor,
  detalhe,
}: {
  titulo: string;
  valor: string;
  detalhe?: string;
}) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
      <div className="text-xs text-slate-500">{titulo}</div>
      <div className="mt-0.5 text-sm font-semibold text-slate-800">{valor}</div>
      {detalhe && (
        <div className="mt-0.5 text-[11px] text-slate-500">{detalhe}</div>
      )}
    </div>
  );
}

function TabelaCentros({
  linhas,
}: {
  linhas: ReadonlyArray<readonly [string, number]>;
}) {
  return (
    <div className="mt-3 max-h-80 overflow-auto rounded-md border border-slate-200">
      <table className="w-full text-xs">
        <thead className="sticky top-0 bg-slate-100 text-slate-600">
          <tr>
            <th className="px-3 py-2 text-left font-semibold">
              Centro de custo
            </th>
            <th className="px-3 py-2 text-right font-semibold">Valor mensal</th>
          </tr>
        </thead>
        <tbody>
          {linhas.map(([nome, valor]) => (
            <tr key={nome} className="border-t border-slate-100">
              <td className="px-3 py-1.5">{nome}</td>
              <td className="px-3 py-1.5 text-right font-mono">
                {moeda(valor)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function FechamentoNovembro2026({
  resultadoFinalJanNov,
}: {
  resultadoFinalJanNov: number | null;
}) {
  const administracaoPaga = 151_850.92;
  const expedicaoPagoDireto = 16_311.95;

  return (
    <Card className="border-blue-200 shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="flex flex-wrap items-center gap-2 text-base text-slate-800">
          <FileText size={17} className="text-blue-700" />
          Fechamento documental — novembro/2026
          <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-semibold text-blue-800">
            rateio por centro inicia em dezembro
          </span>
        </CardTitle>
        <p className="text-xs leading-relaxed text-slate-600">
          As fontes preservam conceitos distintos: O.S. do MubiSys, receita
          reconhecida no DRE, entradas bancárias e pagamentos por centro. Os
          valores não foram somados entre si como se fossem a mesma medida.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-3">
          <Indicador
            titulo="Média de O.S. MubiSys · Jan–Nov"
            valor={moeda(mediaOsJanNov)}
            detalhe="Valor total de O.S.; não é entrada de caixa"
          />
          <Indicador
            titulo="Base média após 10% + 3%"
            valor={moeda(mediaOsJanNov * 0.87)}
            detalhe="Simulação sobre O.S.; não é imposto apurado"
          />
          <Indicador
            titulo="O.S. de novembro"
            valor={moeda(444_224)}
            detalhe="162 normais no relatório de resultado"
          />
          <Indicador
            titulo="Base de novembro após 10% + 3%"
            valor={moeda(baseLiquidaNovembro)}
            detalhe="O.S. × 87%"
          />
          <Indicador
            titulo="Saldo de entradas e saídas · novembro"
            valor={moeda(-32_934.89)}
            detalhe="Entradas de R$ 453.295,48 − saídas de R$ 486.230,37"
          />
          <Indicador
            titulo="Resultado final acumulado · Jan–Nov"
            valor={resultadoFinalJanNov == null ? "Dados incompletos" : moeda(resultadoFinalJanNov)}
            detalhe="TL3 de Jan–Out + lucro líquido do fechamento de novembro"
          />
        </div>

        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-900">
          As baixas individuais de recebimentos do MubiSys em novembro somam R$ 445.295,48; o fechamento registra R$ 453.295,48. A diferença de R$ 8.000,00 deixa a consulta por eventos com déficit acumulado diferente e requer conciliação.
        </p>

        <div className="rounded-lg border border-blue-100 bg-blue-50/60 px-3 py-2.5 text-xs leading-relaxed text-slate-700">
          <strong>Bases reportadas em novembro:</strong> Receita Operacional
          Bruta no DRE {moeda(419_152.54)}; Receita Efetiva de caixa{" "}
          {moeda(421_442.54)}; Pedidos de Vendas Aprovados {moeda(444_985)}; e
          Valor Total das O.S. {moeda(444_224)}. A diferença de R$ 761,00 entre
          pedidos aprovados e O.S. permanece identificada, sem substituir um
          valor pelo outro. A média do DRE de janeiro a novembro é R$
          347.535,51.
        </div>

        <p className="text-[11px] leading-relaxed text-slate-500">
          O total das linhas de receita do DRE soma R$ 453.686,77 e o de
          despesas R$ 486.621,66; no fluxo de caixa, as entradas somam R$
          453.295,48 e as saídas R$ 486.230,37. As duas visões chegam ao mesmo
          resultado de R$ -32.934,89, mas diferem R$ 391,29 em cada total.
          Mantidas separadas para conferência.
        </p>

        <p className="text-[11px] leading-relaxed text-slate-500">
          A média de O.S. Jan–Nov, calculada sobre os valores mensais
          arredondados do relatório, é R$ 380.216,64. Após as premissas de 10%
          de impostos e 3% de comissão, a base média estimada é R$ 330.788,47.
          Essa base não substitui o faturamento contábil nem o valor de caixa.
        </p>

        <div className="grid gap-3 lg:grid-cols-2">
          <section className="rounded-lg border border-slate-200 p-3">
            <h4 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
              <Landmark size={15} /> Conciliação bancária
            </h4>
            <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
              <span className="text-slate-500">Entradas no extrato</span>
              <strong>{moeda(455_459.7)}</strong>
              <span className="text-slate-500">Entradas no sistema</span>
              <strong>{moeda(453_295.48)}</strong>
              <span className="text-slate-500">Diferença de entradas</span>
              <strong className="text-amber-700">{moeda(2_164.22)}</strong>
              <span className="text-slate-500">Saídas no extrato</span>
              <strong>{moeda(488_394.59)}</strong>
              <span className="text-slate-500">Saídas no sistema</span>
              <strong>{moeda(486_230.37)}</strong>
              <span className="text-slate-500">Movimentações conferidas</span>
              <strong>840</strong>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
              Diferenças identificadas: Nubank R$ 1.351,68 e Mercado Pago R$
              812,54. As O.S. 7358 (R$ 650,00) e 7390 (R$ 567,00) constam no
              sistema sem baixa no extrato; o cofre não tem extrato oficial.
            </p>
          </section>

          <section className="rounded-lg border border-amber-200 bg-amber-50/60 p-3">
            <h4 className="flex items-center gap-2 text-sm font-semibold text-amber-900">
              <AlertTriangle size={15} /> Incidência de ADM e Expedição
            </h4>
            <div className="mt-2 space-y-1 text-xs text-slate-700">
              <p>
                Referência dos percentuais abaixo: base média mensal de O.S. de
                janeiro a novembro, após as deduções estimadas de 10% de
                impostos e 3% de comissão ={" "}
                <strong>{moeda(baseMediaLiquida)}</strong>. No mês de novembro,
                isoladamente, a base calculada sobre R$ 444.224,00 seria{" "}
                {moeda(baseLiquidaNovembro)}.
              </p>
              <p>
                Grupo Administração em contas pagas com centro ajustado:{" "}
                <strong>
                  {moeda(administracaoPaga)} (
                  {percentual((administracaoPaga / baseMediaLiquida) * 100)})
                </strong>
                , somando Diretoria e Gestão, Administrativo e Contabilidade e
                Fiscal. Comparado à média mensal de O.S. de janeiro a novembro,
                após a premissa de 13%.
              </p>
              <p>
                Expedição Física e Embalagem:{" "}
                <strong>
                  {moeda(expedicaoPagoDireto)} (
                  {percentual((expedicaoPagoDireto / baseMediaLiquida) * 100)})
                </strong>{" "}
                em contas pagas classificadas diretamente, comparado à mesma
                base média. Não inclui rateio de custos compartilhados.
              </p>
            </div>
          </section>
        </div>

        <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2.5 text-xs leading-relaxed text-blue-900">
          <strong>Início do rateio:</strong> novembro tem pagamentos
          classificados por centro na planilha de contas pagas, mas não há série
          histórica de rateio gerencial validada. O processo de rateio por
          centro começa em dezembro. Os percentuais acima são referências
          iniciais baseadas nos pagamentos classificados e na premissa de 13% de
          deduções; não incluem custos compartilhados.
        </div>

        <details className="rounded-lg border border-slate-200 p-3">
          <summary className="cursor-pointer text-sm font-semibold text-slate-800">
            Pagamentos classificados por centro · novembro · 475 lançamentos ·
            R$ 483.324,45
          </summary>
          <p className="mt-2 text-[11px] text-slate-500">
            Valores pagos no mês e classificados por centro de custo; esta
            tabela não representa o rateio de custos compartilhados.
          </p>
          <TabelaCentros linhas={centrosContasPagas} />
        </details>

        <details className="rounded-lg border border-slate-200 p-3">
          <summary className="cursor-pointer text-sm font-semibold text-slate-800">
            Faturamento de O.S. informado pelo relatório · janeiro a novembro
          </summary>
          <div className="mt-3 grid grid-cols-3 gap-2 text-xs sm:grid-cols-6 lg:grid-cols-11">
            {osPorMes.map(({ mes, valor }) => (
              <div
                key={mes}
                className="rounded-md bg-slate-50 px-2 py-1.5 text-center"
              >
                <div className="text-slate-500">{mes}</div>
                <div className="font-mono font-semibold">{moeda(valor)}</div>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
            Novembro: 162 O.S. normais e 4 retrabalhos. Os percentuais de margem
            e o resultado final mencionados aqui pertencem ao relatório de O.S.,
            não ao resultado líquido da empresa. O relatório aponta cinco
            O.S. sem matéria-prima lançada, cerca de R$ 43,7 mil; a margem de
            contribuição cairia de 56,3% para 52,8% e o resultado final das O.S. de 29,4%
            para 23,0% após corrigir esse custo. O relatório mostra R$
            444.224,00, enquanto o histórico de O.S. atualmente salvo no app
            soma R$ 436.971,05 em vendas normais não canceladas (diferença de R$
            7.252,95); a fonte deve ser conferida antes de fechar a série.
          </p>
        </details>

        <details className="rounded-lg border border-slate-200 p-3">
          <summary className="cursor-pointer text-sm font-semibold text-slate-800">
            Arquivos de origem usados nesta inclusão
          </summary>
          <ul className="mt-2 grid gap-1 text-[11px] text-slate-500 sm:grid-cols-2">
            <li>2026.11 - Auditoria de Contas Bancárias.xlsx</li>
            <li>2026.11 - Fechamento Financeiro.xlsx</li>
            <li>2026.11 - Contas Pagas - Centro de Custo ajustado.xlsx</li>
            <li>Rateio formal por centro: inicia em dezembro/2026</li>
            <li>2026.11 - Relatório de Resultado O.S.pdf</li>
            <li>2026.11 - Apresentação Fechamento.pdf</li>
          </ul>
        </details>

        <div className="border-t border-slate-100 pt-3 text-[11px] leading-relaxed text-slate-500">
          <strong className="text-slate-700">Cobertura:</strong> Nesta conversa
          foram enviados documentos específicos de novembro. O fechamento
          financeiro e os relatórios de O.S. contêm comparativos mensais de
          janeiro a novembro; isso não significa que recebemos os documentos
          completos de cada mês. No app havia lançamentos agregados de janeiro a
          outubro e nenhum DRE mensal salvo. Os documentos de auditoria bancária
          e contas pagas por centro enviados são de novembro. O rateio gerencial
          por centro começa em dezembro.
        </div>
      </CardContent>
    </Card>
  );
}
