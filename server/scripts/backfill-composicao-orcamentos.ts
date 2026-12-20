/**
 * Reconsulta o detalhe de orçamentos do MubiSys para preencher a composição
 * usada na conversão por acabamento. Seguro para retomar: só atualiza itens
 * ausentes/vazios e grava cada resposta individualmente.
 *
 * Por padrão só conta os registros pendentes. Para gravar, use --gravar e
 * confirme explicitamente host/banco. Em produção, use --prod também.
 *
 *   yarn tsx server/scripts/backfill-composicao-orcamentos.ts
 *   yarn tsx server/scripts/backfill-composicao-orcamentos.ts --prod --gravar --confirmo-alvo=host/banco
 *   yarn tsx server/scripts/backfill-composicao-orcamentos.ts --prod --gravar --max=100 --confirmo-alvo=host/banco
 */
import "dotenv/config";
import { config } from "dotenv";
import { resolve } from "node:path";

config({ path: resolve(process.cwd(), "..", ".env"), override: false });

const arg = (nome: string) => process.argv.slice(2).find(value => value.startsWith(`--${nome}=`))?.slice(nome.length + 3);
const dormir = (ms: number) => new Promise<void>(resolvePromise => setTimeout(resolvePromise, ms));

async function main() {
  if (process.argv.includes("--prod")) {
    if (!process.env.PRODUCTION_DATABASE_URL) throw new Error("PRODUCTION_DATABASE_URL não está definida.");
    process.env.DATABASE_URL = process.env.PRODUCTION_DATABASE_URL;
  }

  const gravar = process.argv.includes("--gravar");
  const limiteArg = arg("max");
  const limite = limiteArg ? Number(limiteArg) : Number.POSITIVE_INFINITY;
  if (!(limite > 0) || (Number.isFinite(limite) && !Number.isInteger(limite))) {
    throw new Error("--max precisa ser um inteiro positivo.");
  }

  const [{ getDb }, { historicoOrcamentos }, { and, asc, eq, isNotNull, isNull, or, sql }, { buscarOrcamentoPorNumero }, { confirmarAlvo, identificarAlvo }] = await Promise.all([
    import("../db/db"),
    import("../../drizzle/schema"),
    import("drizzle-orm"),
    import("../integrations/mubisys-client"),
    import("../sync/backfill-historico-orcamentos"),
  ]);

  const alvo = gravar
    ? confirmarAlvo(process.env.DATABASE_URL, arg("confirmo-alvo"))
    : identificarAlvo(process.env.DATABASE_URL);
  const db = await getDb();
  if (!db) throw new Error("Banco indisponível.");

  const pendentes = await db.select({ orcNumero: historicoOrcamentos.orcNumero })
    .from(historicoOrcamentos)
    .where(and(
      or(isNull(historicoOrcamentos.itensJson), sql`jsonb_typeof(${historicoOrcamentos.itensJson}) = 'array'`),
      isNotNull(historicoOrcamentos.orcNumero),
    ))
    .orderBy(asc(historicoOrcamentos.ano), asc(historicoOrcamentos.mes), asc(historicoOrcamentos.orcNumero));
  const unicos = [...new Set(pendentes.map(row => row.orcNumero).filter((numero): numero is string => !!numero))].slice(0, limite);
  console.log(`${gravar ? "GRAVANDO" : "SIMULAÇÃO (nenhuma consulta de detalhe nem gravação)"} em ${alvo}: ${pendentes.length} linhas sem composição confirmada; até ${unicos.length} orçamento(s) nesta execução.`);
  if (!gravar) {
    await (await import("../db/db-connection")).getPool().end();
    return;
  }

  let consultados = 0;
  let gravados = 0;
  let vaziosConfirmados = 0;
  let semDetalhe = 0;
  let falhas = 0;
  for (const numero of unicos) {
    try {
      const orcamento = await buscarOrcamentoPorNumero(numero);
      consultados++;
      if (!orcamento || String(orcamento.sequencial_orcamento) !== numero || !Array.isArray(orcamento.itens)) {
        semDetalhe++;
      } else {
        const itens = orcamento.itens.map(item => ({
          item: typeof item.item === "string" ? item.item : null,
          modelo: typeof item.modelo === "string" ? item.modelo : null,
          variacao: typeof item.variacao === "string" ? item.variacao : null,
          descricao: typeof item.descricao === "string" ? item.descricao : null,
          quantidade: Number.isFinite(Number(item.quantidade)) ? Number(item.quantidade) : null,
          valor_total: Number.isFinite(Number(item.valor_total)) ? Number(item.valor_total) : null,
        }));
        const atualizadas = await db.update(historicoOrcamentos)
          .set({ itensJson: { origem: "mubisys_detalhe", confirmado: true, itens } })
          .where(and(
            eq(historicoOrcamentos.orcNumero, numero),
            or(isNull(historicoOrcamentos.itensJson), sql`jsonb_typeof(${historicoOrcamentos.itensJson}) = 'array'`),
          ))
          .returning({ id: historicoOrcamentos.id });
        gravados += atualizadas.length;
        if (itens.length === 0) vaziosConfirmados++;
      }
    } catch {
      // Não imprime erro/payload do ERP: o próximo lote pode retomar os pendentes.
      falhas++;
    }
    if (consultados > 0 && consultados % 100 === 0) {
      console.log(`${consultados}/${unicos.length} consultados · ${gravados} gravados · ${vaziosConfirmados} vazios confirmados · ${semDetalhe} sem detalhe · ${falhas} falhas`);
    }
    await dormir(150);
  }

  console.log(`Concluído: ${consultados} consultados, ${gravados} composições gravadas, ${vaziosConfirmados} listas vazias confirmadas (sem acabamento), ${semDetalhe} sem detalhe disponível, ${falhas} falhas.`);
  await (await import("../db/db-connection")).getPool().end();
  if (semDetalhe || falhas) process.exitCode = 2;
}

main().catch(async erro => {
  const erroSeguro = erro as { name?: unknown; code?: unknown; cause?: { name?: unknown; code?: unknown } };
  console.error("Falha no backfill de composição:", erroSeguro?.cause?.name ?? erroSeguro?.name ?? "erro desconhecido", erroSeguro?.cause?.code ?? erroSeguro?.code ?? "");
  try { await (await import("../db/db-connection")).getPool().end(); } catch { /* conexão ainda não inicializada */ }
  process.exitCode = 1;
});

