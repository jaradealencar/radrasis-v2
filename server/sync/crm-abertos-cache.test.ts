import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const db = {
    select: vi.fn(),
    from: vi.fn(),
    where: vi.fn(),
    limit: vi.fn(),
    insert: vi.fn(),
    values: vi.fn(),
    update: vi.fn(),
    set: vi.fn(),
  };
  return { db, getDb: vi.fn(), listarOrcamentosMubiSys: vi.fn() };
});

vi.mock("../db/db", () => ({ getDb: mocks.getDb }));
vi.mock("../integrations/mubisys-client", () => ({ listarOrcamentosMubiSys: mocks.listarOrcamentosMubiSys }));

import { refreshCrmAbertosFatia } from "./crm-abertos-cache";

describe("refreshCrmAbertosFatia", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getDb.mockResolvedValue(mocks.db);
    mocks.db.select.mockReturnValue(mocks.db);
    mocks.db.from.mockReturnValue(mocks.db);
    mocks.db.where.mockReturnValue(mocks.db);
    mocks.db.limit.mockResolvedValue([]);
    mocks.db.insert.mockReturnValue(mocks.db);
    mocks.db.values.mockResolvedValue([]);
    mocks.db.update.mockReturnValue(mocks.db);
    mocks.db.set.mockReturnValue(mocks.db);
    mocks.listarOrcamentosMubiSys.mockResolvedValue({
      itens: [{ id: 1, data_cadastro: "2026-12-17 09:00:00" }],
      completo: true,
    });
  });

  it("não marca uma fatia como sincronizada se a gravação do cache falhar", async () => {
    mocks.db.values.mockRejectedValueOnce(new Error("falha simulada de persistência"));

    await expect(refreshCrmAbertosFatia("crm_abertos_15d", 45, 0))
      .rejects.toThrow("Não foi possível persistir o cache de propostas do CRM.");

    // A gravação de cobertura usa INSERT/UPDATE também; só a primeira chamada
    // (cache de propostas) deve ocorrer antes da falha.
    expect(mocks.db.values).toHaveBeenCalledTimes(1);
  });

  it("compartilha chamadas simultâneas da mesma fatia", async () => {
    let resolver!: (value: { itens: { id: number; data_cadastro: string }[]; completo: boolean }) => void;
    mocks.listarOrcamentosMubiSys.mockImplementation(() => new Promise((resolve) => { resolver = resolve; }));

    const primeira = refreshCrmAbertosFatia("crm_abertos_15d", 45, 0);
    const segunda = refreshCrmAbertosFatia("crm_abertos_15d", 45, 0);
    await Promise.resolve();

    expect(mocks.listarOrcamentosMubiSys).toHaveBeenCalledTimes(1);
    resolver({ itens: [{ id: 1, data_cadastro: "2026-12-17 09:00:00" }], completo: true });
    await expect(Promise.all([primeira, segunda])).resolves.toHaveLength(2);
  });
});
