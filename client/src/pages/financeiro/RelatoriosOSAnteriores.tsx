import { FileBarChart2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const relatorios = {
  2025: [
    {
      mes: "Novembro",
      totalOs: 431_230.95,
      faturado: 416_280.32,
      descontos: 4_316.21,
      custos: 353_388.01,
      resultado: 62_892.3,
      margem: 16.89,
      arquivos: "Relatório de Vendas por O.S. + Base de O.S.",
    },
    {
      mes: "Dezembro",
      totalOs: 299_968.95,
      faturado: null,
      descontos: 2_309.62,
      custos: 235_561.7,
      resultado: 53_175.4,
      margem: 19.91,
      arquivos: "Relatório de Vendas por O.S.",
    },
  ],
  2026: [
    {
      mes: "Janeiro",
      totalOs: 202_986.75,
      faturado: null,
      descontos: 2_013.89,
      custos: 153_437.19,
      resultado: 46_645.8,
      margem: 20.18,
      arquivos: "Relatório de Vendas por O.S.",
    },
    {
      mes: "Fevereiro",
      totalOs: 363_304.23,
      faturado: null,
      descontos: 2_192.32,
      custos: 260_226.7,
      resultado: 100_498.67,
      margem: 19.64,
      arquivos: "Relatório de Vendas por O.S.",
    },
  ],
} as const;

function moeda(valor: number | null) {
  return valor == null
    ? "—"
    : valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export default function RelatoriosOSAnteriores({ ano }: { ano: 2025 | 2026 }) {
  const linhas = relatorios[ano];

  return (
    <Card className="border-slate-200">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm text-slate-800">
          <FileBarChart2 size={16} className="text-blue-700" />
          Relatórios de resultado das O.S. recebidos · {ano}
        </CardTitle>
        <p className="text-xs text-slate-500">
          O resultado e a margem são das O.S. e não representam o lucro líquido da empresa: não substituem TL3, DRE ou conciliação do caixa mensal.
        </p>
      </CardHeader>
      <CardContent className="overflow-x-auto pt-0">
        <table className="w-full min-w-[760px] text-xs">
          <thead className="border-b text-left text-slate-500">
            <tr>
              <th className="py-2 pr-3">Mês</th>
              <th className="px-2 py-2 text-right">Valor total O.S.</th>
              <th className="px-2 py-2 text-right">Faturado</th>
              <th className="px-2 py-2 text-right">Descontos</th>
              <th className="px-2 py-2 text-right">Custos</th>
              <th className="px-2 py-2 text-right">Resultado das O.S.</th>
              <th className="px-2 py-2 text-right">Margem</th>
              <th className="py-2 pl-3 text-left">Fonte</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((linha) => (
              <tr key={linha.mes} className="border-b last:border-0">
                <td className="py-2 pr-3 font-medium text-slate-700">{linha.mes}</td>
                <td className="px-2 py-2 text-right font-mono">{moeda(linha.totalOs)}</td>
                <td className="px-2 py-2 text-right font-mono">{moeda(linha.faturado)}</td>
                <td className="px-2 py-2 text-right font-mono">{moeda(linha.descontos)}</td>
                <td className="px-2 py-2 text-right font-mono">{moeda(linha.custos)}</td>
                <td className="px-2 py-2 text-right font-mono font-semibold">{moeda(linha.resultado)}</td>
                <td className="px-2 py-2 text-right">{linha.margem.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}%</td>
                <td className="py-2 pl-3 text-slate-500">{linha.arquivos}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {ano === 2025 && (
          <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
            Em novembro, o total das O.S. (R$ 431.230,95) difere do faturado informado na base (R$ 416.280,32). Os valores foram mantidos em colunas separadas.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
