export const ESTUDIO_CONFIGURACAO_ID = 1;
export const ESTUDIO_CONFIGURACAO_CHAVE_CPQ_REVISION = "__cpq_revision";
export const ESTUDIO_CONFIGURACAO_CHAVE_PRECIFICACAO = "__precificacao_v1";

export type ConfiguracaoJson = Record<string, unknown>;

export function ehObjetoJson(value: unknown): value is ConfiguracaoJson {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A revisão do CPQ é independente da revisão do bloco da Precificação. */
export function lerRevisaoCpq(configuracao: unknown): number | null {
  if (configuracao === undefined) return 0;
  if (!ehObjetoJson(configuracao)) return null;
  if (!Object.hasOwn(configuracao, ESTUDIO_CONFIGURACAO_CHAVE_CPQ_REVISION))
    return 0;
  const revisao = configuracao[ESTUDIO_CONFIGURACAO_CHAVE_CPQ_REVISION];
  return typeof revisao === "number" &&
    Number.isSafeInteger(revisao) &&
    revisao >= 0
    ? revisao
    : null;
}

export function filtrarCamposCpq(
  configuracao: unknown,
  camposPermitidos: ReadonlySet<string>
): ConfiguracaoJson {
  if (!ehObjetoJson(configuracao)) return {};
  return Object.fromEntries(
    Object.entries(configuracao).filter(([chave]) =>
      camposPermitidos.has(chave)
    )
  );
}

/** Mantém todas as chaves armazenadas e substitui apenas campos validados do CPQ. */
export function mesclarConfiguracaoCpq(
  configuracaoAtual: unknown,
  configuracaoCpqValidada: ConfiguracaoJson,
  revisao: number
): ConfiguracaoJson {
  return {
    ...(ehObjetoJson(configuracaoAtual) ? configuracaoAtual : {}),
    ...configuracaoCpqValidada,
    [ESTUDIO_CONFIGURACAO_CHAVE_CPQ_REVISION]: revisao,
  };
}
