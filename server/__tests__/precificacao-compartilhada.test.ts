import { describe, expect, it } from "vitest";
import {
  CHAVE_PRECIFICACAO_COMPARTILHADA,
  lerRegistroPrecificacaoCompartilhada,
} from "../services/precificacaoCompartilhada";

describe("estado compartilhado da Precificação", () => {
  it("lê o bloco versionado sem depender das demais configurações", () => {
    const registro = {
      schemaVersion: 1 as const,
      state: { centros: [{ nome: "Montagem", horas: 12 }] },
      createdBy: "gestor-1",
      updatedBy: "vendedora-2",
      sharedWith: ["vendedora-2"],
      revision: 3,
      updatedAt: "2026-12-18T19:00:00.000Z",
    };

    expect(
      lerRegistroPrecificacaoCompartilhada({
        custoFixoPct: 40,
        [CHAVE_PRECIFICACAO_COMPARTILHADA]: registro,
      })
    ).toEqual(registro);
  });

  it("bloqueia blocos ausentes ou inválidos sem reinterpretá-los", () => {
    expect(lerRegistroPrecificacaoCompartilhada({ custoFixoPct: 40 })).toBeNull();
    expect(
      lerRegistroPrecificacaoCompartilhada({
        [CHAVE_PRECIFICACAO_COMPARTILHADA]: {
          schemaVersion: 2,
          revision: "3",
        },
      })
    ).toBeNull();
  });
});
