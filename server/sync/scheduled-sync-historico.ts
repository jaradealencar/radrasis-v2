/**
 * Sincronização de `historico_os` / `historico_orcamentos` a partir da API MubiSys.
 *
 * Diferente de `scheduled-sync-os.ts` (que mantém `erp_os_cache`, uma janela
 * rolante curta e "quente"), este sync grava na base histórica permanente
 * usada pela regra de "cliente novo/reativado/recorrente" (ver
 * `isClienteNovoPorRecencia` em `../routers/performanceComercial.ts`) e por
 * todos os relatórios comerciais que dependem de `historico_os`/
 * `historico_orcamentos`. Por isso é bucketizado por mês-calendário (mes/ano),
 * não por janela de dias, e faz upsert por `osNumero`/`orcNumero` (índice
 * único criado na migration 0012) — rodar duas vezes para o mesmo mês nunca
 * duplica linha, só atualiza (útil pro mês corrente, que muda todo dia, e
 * pro mês fechado, cujo faturamento/status ainda pode mudar por alguns dias).
 *
 * Gravação em lotes (INSERT multi-linha), não um INSERT por OS: um mês cheio
 * tem ~200-800 OS e ~500-800 orçamentos, e um loop de round-trips individuais
 * facilmente estoura o `maxDuration` de 60s da Vercel — mesmo problema já
 * documentado em docs/cron-qstash.md para `erp_os_cache`.
 *
 * Mapeamento de custo é best-effort: a API MubiSys não expõe "mão de obra" e
 * "tarifas financeiras" como campos próprios (usamos valor_processos_realizados
 * e 0, respectivamente) nem uma "contribuição" distinta do resultado — por
 * isso contribuicaoReais/Pct espelham resultadoReais/Pct. Isso é suficiente
 * pra faturamento, ticket médio e a regra de novo/reativado/recorrente
 * (que só dependem de empresa + data + valor), mas não deve ser tratado como
 * DRE granular linha a linha.
 */

import { queryDatabase } from '../db/db-connection';
import { listarOSMubiSys, listarOrcamentosMubiSys, type MubiSysOS, type MubiSysOrcamento } from '../integrations/mubisys-client';

export interface SincronizarHistoricoResultado {
  mes: number;
  ano: number;
  osProcessadas: number;
  orcamentosProcessados: number;
  status: 'SUCESSO' | 'ERRO';
  mensagemErro?: string;
}

const pad = (n: number) => String(n).padStart(2, '0');

function nomeCliente(clienteRaw: unknown): string {
  if (typeof clienteRaw === 'object' && clienteRaw !== null) {
    return String((clienteRaw as any)?.nome ?? (clienteRaw as any)?.razao_social ?? '');
  }
  return String(clienteRaw ?? '');
}

function primeiroEndereco(os: MubiSysOS): { cidade: string; estado: string } {
  const e = (os as any).cliente_endereco?.[0];
  return { cidade: e?.cidade ?? '', estado: e?.estado ?? '' };
}

const UFS_VALIDAS = new Set([
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG',
  'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
]);

function enderecoDoOrcamento(orc: MubiSysOrcamento): { cidade: string | null; estado: string | null } {
  const cliente = typeof orc.cliente === 'object' && orc.cliente !== null ? orc.cliente as any : null;
  const raw = (orc as any).cliente_endereco ?? cliente?.cliente_endereco ?? cliente?.enderecos ?? cliente?.endereco;
  const enderecos: any[] = Array.isArray(raw) ? raw : raw ? [raw] : [];
  let primeiraCidade: string | null = null;

  for (const endereco of enderecos) {
    const cidade = typeof endereco?.cidade === 'string' ? endereco.cidade.trim().slice(0, 128) || null : null;
    const ufRaw = String(endereco?.estado ?? endereco?.uf ?? '').trim().toUpperCase();
    const estado = UFS_VALIDAS.has(ufRaw) ? ufRaw : null;
    primeiraCidade ??= cidade;
    if (estado) return { cidade: cidade ?? primeiraCidade, estado };
  }

  return { cidade: primeiraCidade, estado: null };
}

/** Celular do cliente na OS — mesmo campo e mesma preferência (primeiro contato ATIVO com
 * número; senão o primeiro com número) de `extrairContatoDaOs` em
 * ../routers/performanceComercial.ts. Duplicado aqui (em vez de importado) de propósito: este
 * módulo de sync não deve depender de um arquivo de router. Se um dia divergirem, é bug —
 * mantenha os dois em sincronia. */
function primeiroTelefone(os: MubiSysOS): string {
  const contatos: any[] = Array.isArray((os as any).cliente_contato) ? (os as any).cliente_contato : [];
  const numeroDe = (c: any) => c?.celular || c?.telefone || c?.fone || '';
  const ativo = (c: any) => String(c?.status ?? '').toLowerCase() !== 'inativo';
  const escolhido = contatos.find(c => numeroDe(c) && ativo(c)) ?? contatos.find(c => numeroDe(c));
  return numeroDe(escolhido);
}

const HISTORICO_OS_COLS = [
  'osNumero', 'tipoOs', 'empresa', 'trabalho', 'logistica', 'dataAprovacao', 'dataEntrega', 'dataFaturamento',
  'status', 'vendedor', 'valorTotal', 'descontos', 'valorOs', 'materiaPrima', 'custoFixo', 'maoDeObra',
  'tarifasFinanceiras', 'comissoesInternas', 'comissoesExternas', 'terceirizados', 'tributos', 'custosTotal',
  'resultadoReais', 'resultadoPct', 'contribuicaoReais', 'contribuicaoPct', 'cidade', 'estado', 'telefone', 'clienteId', 'mes', 'ano',
];

export const HISTORICO_ORC_COLS = [
  'orcNumero', 'empresa', 'trabalho', 'dataCadastro', 'validade', 'vendedor', 'status', 'motivoCancelamento',
  'total', 'custosTotal', 'margemLiquida', 'clienteId', 'itensJson', 'mes', 'ano', 'cidade', 'estado',
];

function osParaLinha(os: MubiSysOS, mes: number, ano: number): Record<string, unknown> {
  const valorTotal = Number((os as any).valor_total) || 0;
  const valorDesconto = Number((os as any).valor_desconto) || 0;
  const valorCusto = Number((os as any).valor_custo) || 0;
  const valorMargem = Number((os as any).valor_margem) || 0;
  const resultadoPct = valorTotal > 0 ? (valorMargem / valorTotal) * 100 : 0;
  const { cidade, estado } = primeiroEndereco(os);
  const telefone = primeiroTelefone(os);

  return {
    osNumero: String(os.sequencial_ordem || os.numero_pedido_compra || os.id || ''),
    tipoOs: os.tipo ?? '',
    empresa: nomeCliente(os.cliente),
    trabalho: os.nome_trabalho ?? null,
    logistica: (os as any).logistica ?? null,
    dataAprovacao: os.data_aprovacao ?? null,
    dataEntrega: os.data_entrega ?? null,
    dataFaturamento: (os as any).data_faturamento ?? null,
    status: os.status ?? null,
    vendedor: os.vendedor || os.atendente || null,
    valorTotal: valorTotal.toFixed(2),
    descontos: valorDesconto.toFixed(2),
    valorOs: (valorTotal - valorDesconto).toFixed(2),
    materiaPrima: (Number((os as any).valor_materia_prima) || 0).toFixed(2),
    custoFixo: (Number((os as any).valor_fixo_rateado) || 0).toFixed(2),
    maoDeObra: (Number((os as any).valor_processos_realizados) || 0).toFixed(2),
    tarifasFinanceiras: '0.00',
    comissoesInternas: (Number((os as any).valor_comissao_interna) || 0).toFixed(2),
    comissoesExternas: (Number((os as any).valor_comissao_externa) || 0).toFixed(2),
    terceirizados: (Number((os as any).valor_terceiros) || 0).toFixed(2),
    tributos: (Number((os as any).valor_tributos) || 0).toFixed(2),
    custosTotal: valorCusto.toFixed(2),
    resultadoReais: valorMargem.toFixed(2),
    resultadoPct: resultadoPct.toFixed(2),
    contribuicaoReais: valorMargem.toFixed(2),
    contribuicaoPct: resultadoPct.toFixed(2),
    cidade,
    estado: estado ? String(estado).slice(0, 2) : null,
    telefone: telefone || null,
    clienteId: Number.isInteger(os.cliente_id) && os.cliente_id > 0 ? os.cliente_id : null,
    mes,
    ano,
  };
}

export function orcParaLinha(orc: MubiSysOrcamento, mes: number, ano: number): Record<string, unknown> {
  const endereco = enderecoDoOrcamento(orc);
  return {
    orcNumero: String(orc.sequencial_orcamento || orc.id || ''),
    empresa: nomeCliente(orc.cliente),
    trabalho: orc.nome_trabalho ?? null,
    dataCadastro: orc.data_cadastro ?? null,
    validade: (orc as any).validade != null ? String((orc as any).validade) : null,
    vendedor: orc.vendedor ?? null,
    status: orc.status ?? null,
    motivoCancelamento: (orc as any).motivo_cancelamento ?? null,
    total: (Number(orc.valor_total) || 0).toFixed(2),
    custosTotal: (Number((orc as any).valor_custo) || 0).toFixed(2),
    margemLiquida: (Number((orc as any).valor_margem) || 0).toFixed(2),
    clienteId: Number.isInteger(orc.cliente_id) && orc.cliente_id > 0 ? orc.cliente_id : null,
    itensJson: JSON.stringify(Array.isArray(orc.itens) ? orc.itens.map(item => ({
      item: typeof item.item === 'string' ? item.item : null,
      descricao: typeof item.descricao === 'string' ? item.descricao : null,
      quantidade: Number.isFinite(Number(item.quantidade)) ? Number(item.quantidade) : null,
      valor_total: Number.isFinite(Number(item.valor_total)) ? Number(item.valor_total) : null,
    })) : []),
    mes,
    ano,
    cidade: endereco.cidade,
    estado: endereco.estado,
  };
}

/** Upsert em lotes por `INSERT ... ON CONFLICT DO UPDATE` — ver nota de topo sobre maxDuration. */
export async function upsertEmLotes(table: string, cols: string[], linhas: Record<string, unknown>[], conflictCol: string, batchSize = 150) {
  if (linhas.length === 0) return 0;
  const colList = cols.map(c => `"${c}"`).join(', ');
  const preservarQuandoAusente = new Set(table === 'historico_orcamentos'
    ? ['cidade', 'estado', 'clienteId']
    : ['clienteId']);
  const updateSet = cols.filter(c => c !== conflictCol).map(c => preservarQuandoAusente.has(c)
    ? `"${c}" = COALESCE(EXCLUDED."${c}", "${table}"."${c}")`
    : `"${c}" = EXCLUDED."${c}"`).join(', ');

  let processadas = 0;
  for (let i = 0; i < linhas.length; i += batchSize) {
    const lote = linhas.slice(i, i + batchSize);
    const values: unknown[] = [];
    const tuplas = lote.map((linha, r) => {
      const base = r * cols.length;
      values.push(...cols.map(c => linha[c] ?? null));
      return '(' + cols.map((_, ci) => `$${base + ci + 1}`).join(', ') + ')';
    });
    const sql = `INSERT INTO ${table} (${colList}) VALUES ${tuplas.join(', ')}
      ON CONFLICT ("${conflictCol}") DO UPDATE SET ${updateSet}`;
    await queryDatabase(sql, values);
    processadas += lote.length;
  }
  return processadas;
}

/** Tamanho de cada janela ao fatiar um mês em sub-períodos — ver nota acima
 * de sincronizarHistoricoDoMubiSys sobre por que o mês inteiro num único
 * request estoura o timeout.
 *
 * 2 dias, e não mais: medido em 12/09/2026, a listagem de orçamentos custa
 * ~0,3s por item devolvido, e a paginação dentro de uma janela é sequencial.
 * 2 dias (~80 orçamentos) fecha em ~26s; 4 dias (~143) já vai a 42s e 7 dias
 * estoura o TIMEOUT_LISTA_MS de 45s. O ganho vem de rodar as janelas em
 * paralelo, não de deixá-las grandes. */
export const DIAS_POR_JANELA = 2;

/** A API do ERP derruba a conexão com frequência (TimeoutError) quando está
 * sob carga. Uma segunda tentativa quase sempre passa, e o custo de tentar de
 * novo é muito menor que o de perder a janela inteira. */
export async function comTentativas<T>(fn: () => Promise<T>, tentativas = 3): Promise<T> {
  let ultimoErro: unknown;
  for (let i = 1; i <= tentativas; i++) {
    try {
      return await fn();
    } catch (erro) {
      ultimoErro = erro;
      if (i < tentativas) await new Promise(r => setTimeout(r, 3_000 * i));
    }
  }
  throw ultimoErro;
}

export function fatiarEmJanelas(di: string, df: string, diasPorJanela: number): Array<{ di: string; df: string }> {
  const [anoI, mesI, diaI] = di.split('-').map(Number);
  const inicio = new Date(Date.UTC(anoI, mesI - 1, diaI));
  const [anoF, mesF, diaF] = df.split('-').map(Number);
  const fim = new Date(Date.UTC(anoF, mesF - 1, diaF));

  const janelas: Array<{ di: string; df: string }> = [];
  let cursor = new Date(inicio);
  while (cursor <= fim) {
    const janelaFim = new Date(cursor);
    janelaFim.setUTCDate(janelaFim.getUTCDate() + diasPorJanela - 1);
    if (janelaFim > fim) janelaFim.setTime(fim.getTime());
    janelas.push({ di: cursor.toISOString().slice(0, 10), df: janelaFim.toISOString().slice(0, 10) });
    cursor = new Date(janelaFim);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return janelas;
}

/**
 * Sincroniza um único mês-calendário (mes/ano) de `historico_os` +
 * `historico_orcamentos` a partir da API MubiSys ao vivo.
 *
 * O mês inteiro NUNCA é pedido num único request: medido em 09/09/2026, só a
 * listagem de orçamentos de 9 dias já levou ~17s — um mês inteiro (~30 dias)
 * extrapola para perto/além do timeout de 45s (TIMEOUT_LISTA_MS), e é
 * exatamente isso que fez a sincronização de historico_os parar de avançar
 * a partir de 01/09/2026 (ver docs/cron-qstash.md). Em vez de fatiar em
 * chamadas sequenciais (mesma lentidão total, só distribuída), as janelas
 * de `DIAS_POR_JANELA` dias são todas buscadas em paralelo — o tempo total
 * fica perto do de uma única janela, não da soma de todas.
 */
export async function sincronizarHistoricoDoMubiSys(mes: number, ano: number): Promise<SincronizarHistoricoResultado> {
  const lastDay = new Date(ano, mes, 0).getDate();
  const di = `${ano}-${pad(mes)}-01`;
  // Mês corrente: não faz sentido pedir dias futuros do mês (só desperdiça
  // tempo de request sem trazer nada) — capar em hoje.
  const hoje = new Date();
  const ehMesCorrente = ano === hoje.getFullYear() && mes === hoje.getMonth() + 1;
  const df = ehMesCorrente
    ? `${ano}-${pad(mes)}-${pad(hoje.getDate())}`
    : `${ano}-${pad(mes)}-${pad(lastDay)}`;

  try {
    const janelas = fatiarEmJanelas(di, df, DIAS_POR_JANELA);
    console.log(`🔄 [SYNC-HISTORICO] Sincronizando ${pad(mes)}/${ano} (${di}..${df}) em ${janelas.length} janela(s)`);

    // Uma janela por vez. Disparar as janelas em paralelo parece atraente, mas
    // a API do ERP serializa as requisições: medido em 12/09/2026, uma janela
    // de 2 dias sozinha responde em ~26s e as mesmas 6 janelas em paralelo
    // estouram todas o TIMEOUT_LISTA_MS de 45s ao mesmo tempo. Sequencial é
    // mais lento no total, mas é o único modo que conclui.
    const resultados: Array<{ osResult: Awaited<ReturnType<typeof listarOSMubiSys>>; orcResult: Awaited<ReturnType<typeof listarOrcamentosMubiSys>> }> = [];
    const janelasFalhadas: string[] = [];
    for (const janela of janelas) {
      try {
        const osResult = await comTentativas(() => listarOSMubiSys({ status: 'TODOS', filtrodata: 'APROVACAO', datainicial: janela.di, datafinal: janela.df }));
        const orcResult = await comTentativas(() => listarOrcamentosMubiSys({ status: 'TODOS', datainicial: janela.di, datafinal: janela.df }));
        resultados.push({ osResult, orcResult });
      } catch (erroJanela: any) {
        // Uma janela que não fecha não pode descartar as que já vieram: o
        // upsert é idempotente, então gravar o parcial e deixar a próxima
        // execução refazer a janela perdida é melhor que perder tudo.
        janelasFalhadas.push(`${janela.di}..${janela.df}`);
        console.warn(`⚠️ [SYNC-HISTORICO] Janela ${janela.di}..${janela.df} falhou (${erroJanela?.message}) — seguindo com as demais`);
      }
    }
    if (janelasFalhadas.length === janelas.length) throw new Error(`Todas as ${janelas.length} janelas falharam`);

    const osItens = resultados.flatMap(r => r.osResult.itens);
    const orcItens = resultados.flatMap(r => r.orcResult.itens);
    const osCompleto = resultados.every(r => r.osResult.completo);
    const orcCompleto = resultados.every(r => r.orcResult.completo);

    if (!osCompleto) console.warn(`⚠️ [SYNC-HISTORICO] Listagem de OS incompleta para ${mes}/${ano} — teto de páginas atingido`);
    if (!orcCompleto) console.warn(`⚠️ [SYNC-HISTORICO] Listagem de orçamentos incompleta para ${mes}/${ano} — teto de páginas atingido`);

    const linhasOs = osItens
      .map(os => osParaLinha(os, mes, ano))
      .filter(l => l.osNumero);
    const linhasOrc = orcItens
      .map(orc => orcParaLinha(orc, mes, ano))
      .filter(l => l.orcNumero);

    const osProcessadas = await upsertEmLotes('historico_os', HISTORICO_OS_COLS, linhasOs, 'osNumero');
    const orcamentosProcessados = await upsertEmLotes('historico_orcamentos', HISTORICO_ORC_COLS, linhasOrc, 'orcNumero');

    console.log(`✅ [SYNC-HISTORICO] ${pad(mes)}/${ano}: ${osProcessadas} OS, ${orcamentosProcessados} orçamentos`);

    return { mes, ano, osProcessadas, orcamentosProcessados, status: 'SUCESSO' };
  } catch (erro: any) {
    console.error(`❌ [SYNC-HISTORICO] Erro ao sincronizar ${mes}/${ano}:`, erro);
    return { mes, ano, osProcessadas: 0, orcamentosProcessados: 0, status: 'ERRO', mensagemErro: erro?.message || 'Erro desconhecido' };
  }
}

/** Sincroniza o mês corrente e os `mesesAtras` meses anteriores (padrão: mês
 * corrente + anterior, para capturar OS aprovadas no fim do mês passado que
 * só viram faturamento/status atualizado depois de virar o mês). */
export async function sincronizarHistoricoRecente(mesesAtras = 1): Promise<SincronizarHistoricoResultado[]> {
  const hoje = new Date();
  const resultados: SincronizarHistoricoResultado[] = [];
  for (let i = 0; i <= mesesAtras; i++) {
    const d = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1);
    resultados.push(await sincronizarHistoricoDoMubiSys(d.getMonth() + 1, d.getFullYear()));
  }
  return resultados;
}

export interface SincronizarOrcamentosResultado {
  mes: number;
  ano: number;
  /** Orçamentos distintos devolvidos pela API no mês. */
  encontrados: number;
  /** Quantos desses já estão em historico_orcamentos (leitura; null se a consulta falhou). */
  jaExistiam: number | null;
  /** Linhas gravadas (0 em simulação). */
  gravados: number;
  /** false se alguma listagem bateu no teto de páginas — o mês pode estar incompleto. */
  completo: boolean;
  /** Janelas que não fecharam mesmo com tentativas; rodar de novo refaz só o que faltou (upsert). */
  janelasFalhadas: string[];
  porStatus: Record<string, number>;
}

/**
 * Orçamentos de um mês do MubiSys → `historico_orcamentos`, SEM tocar em `historico_os`.
 *
 * Existe para o backfill de meses antigos (ver server/scripts/backfill-historico-orcamentos.ts):
 * `sincronizarHistoricoDoMubiSys` também regrava as OS do mês, e o upsert sobrescreve todas as colunas —
 * inclusive `telefone`, que um backfill anterior pode ter preenchido e que a API nem sempre devolve.
 * Aqui só entram orçamentos, idempotente por `orcNumero` (nunca apaga linha).
 *
 * Com `gravar: false` só lê (API do ERP + um SELECT de contagem) e não escreve em lugar nenhum.
 */
export async function sincronizarSoOrcamentosDoMubiSys(
  mes: number,
  ano: number,
  opts: { gravar: boolean },
): Promise<SincronizarOrcamentosResultado> {
  const di = `${ano}-${pad(mes)}-01`;
  const df = `${ano}-${pad(mes)}-${pad(new Date(ano, mes, 0).getDate())}`;
  const linhas = new Map<string, Record<string, unknown>>();
  const janelasFalhadas: string[] = [];
  let completo = true;

  // Uma janela por vez, como em sincronizarHistoricoDoMubiSys: a API do ERP serializa as requisições.
  for (const janela of fatiarEmJanelas(di, df, DIAS_POR_JANELA)) {
    try {
      const r = await comTentativas(() => listarOrcamentosMubiSys({ status: 'TODOS', datainicial: janela.di, datafinal: janela.df }));
      if (!r.completo) completo = false;
      for (const orc of r.itens) {
        const linha = orcParaLinha(orc, mes, ano);
        // Chave por número: um orçamento repetido no mesmo INSERT faria o ON CONFLICT falhar.
        if (linha.orcNumero) linhas.set(String(linha.orcNumero), linha);
      }
    } catch {
      janelasFalhadas.push(`${janela.di}..${janela.df}`);
    }
  }

  const lista = [...linhas.values()];
  const porStatus: Record<string, number> = {};
  for (const l of lista) {
    const s = String(l.status ?? '(sem status)');
    porStatus[s] = (porStatus[s] ?? 0) + 1;
  }

  let jaExistiam: number | null = null;
  if (lista.length > 0) {
    try {
      const r = await queryDatabase<{ n: number }>(
        'SELECT count(*)::int AS n FROM historico_orcamentos WHERE "orcNumero" = ANY($1::text[])',
        [lista.map(l => String(l.orcNumero))],
      );
      jaExistiam = r.rows[0]?.n ?? 0;
    } catch {
      jaExistiam = null;
    }
  } else {
    jaExistiam = 0;
  }

  const gravados = opts.gravar ? await upsertEmLotes('historico_orcamentos', HISTORICO_ORC_COLS, lista, 'orcNumero') : 0;
  return { mes, ano, encontrados: lista.length, jaExistiam, gravados, completo, janelasFalhadas, porStatus };
}
