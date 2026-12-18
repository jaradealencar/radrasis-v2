import { z } from "zod";
import { ESTUDIO_CONFIGURACAO_CHAVE_PRECIFICACAO } from "./estudioConfigCompartilhada";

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
