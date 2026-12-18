import { describe, expect, it } from "vitest";
import {
  ESTUDIO_CONFIGURACAO_CHAVE_CPQ_REVISION,
  ESTUDIO_CONFIGURACAO_CHAVE_PRECIFICACAO,
  filtrarCamposCpq,
  lerRevisaoCpq,
  mesclarConfiguracaoCpq,
} from "../services/estudioConfigCompartilhada";

describe("configuração compartilhada do CPQ", () => {
  it("isola campos reservados sem apagar chaves desconhecidas", () => {
    const precificacao = { state: { valor: 42 }, revision: 3 };
    const desconhecido = { preservado: true };
    const atual = {
      custoFixoPct: 40,
      [ESTUDIO_CONFIGURACAO_CHAVE_PRECIFICACAO]: precificacao,
      outraChave: desconhecido,
    };

    const camposCpq = filtrarCamposCpq(
      atual,
      new Set(["custoFixoPct"])
    );
    const mesclado = mesclarConfiguracaoCpq(
      atual,
      { custoFixoPct: 45 },
      4
    );

    expect(camposCpq).toEqual({ custoFixoPct: 40 });
    expect(mesclado.custoFixoPct).toBe(45);
    expect(mesclado[ESTUDIO_CONFIGURACAO_CHAVE_PRECIFICACAO]).toEqual(
      precificacao
    );
    expect(mesclado.outraChave).toEqual(desconhecido);
    expect(mesclado[ESTUDIO_CONFIGURACAO_CHAVE_CPQ_REVISION]).toBe(4);
  });

  it("trata revisão ausente como inicial e bloqueia revisão inválida", () => {
    expect(lerRevisaoCpq(undefined)).toBe(0);
    expect(lerRevisaoCpq({ custoFixoPct: 40 })).toBe(0);
    expect(
      lerRevisaoCpq({ [ESTUDIO_CONFIGURACAO_CHAVE_CPQ_REVISION]: 8 })
    ).toBe(8);
    expect(
      lerRevisaoCpq({ [ESTUDIO_CONFIGURACAO_CHAVE_CPQ_REVISION]: "8" })
    ).toBeNull();
    expect(lerRevisaoCpq([])).toBeNull();
  });
});
