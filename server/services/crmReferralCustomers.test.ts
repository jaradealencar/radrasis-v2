import { describe, expect, it } from "vitest";
import {
  groupReferralCustomers,
  referralRequestBlockedUntil,
  summarizeReferralHistory,
  type ReferralCustomer,
} from "./crmReferralCustomers";

function customer(id: number, overrides: Partial<ReferralCustomer> = {}): ReferralCustomer {
  return {
    key: `mubisys:${id}`,
    company: "Gráfica Exemplo",
    phone: "(67) 99123-4567",
    kind: "purchase",
    eventDate: "2026-11-30",
    mubiCustomerId: id,
    contactName: null,
    lastSeller: null,
    reference: null,
    ...overrides,
  };
}

describe("carteira mensal de indicações", () => {
  it("reúne compras e cotações do mesmo cliente e preserva as chaves dos pedidos antigos", () => {
    const purchase = customer(10);
    const groups = groupReferralCustomers([
      purchase,
      customer(11, { company: "GRAFICA  EXEMPLO", phone: "+55 67 99123-4567" }),
      customer(12, { kind: "quote" }),
      customer(11, { key: "purchase:200", company: "Nome registrado anteriormente", phone: null }),
    ]);

    expect(groups).toEqual([{
      ...purchase,
      aliases: ["mubisys:11", "mubisys:12", "purchase:200"],
    }]);
  });

  it("mantém clientes parecidos em linhas distintas quando só o nome ou telefone coincide", () => {
    const groups = groupReferralCustomers([
      customer(10),
      customer(11, { phone: "(67) 99123-8765", kind: "quote" }),
      customer(12, { company: "Outra empresa", kind: "quote" }),
      customer(13, { phone: null, kind: "quote" }),
    ]);

    expect(groups.map(group => group.key)).toEqual(["mubisys:10", "mubisys:11", "mubisys:12", "mubisys:13"]);
  });
});

describe("histórico de indicações por cliente", () => {
  it("soma indicações de outros meses pelo ID do MubiSys ou pelo nome e telefone", () => {
    const current = customer(10, { eventDate: "2026-12-04" });
    const latest = new Date("2026-11-30T13:00:00Z");
    const history = summarizeReferralHistory(
      [current, customer(20, { phone: null })],
      [
        {
          ...customer(10, { company: "Nome anterior", phone: null }),
          count: 2,
          lastReferralAt: new Date("2026-10-18T13:00:00Z"),
        },
        {
          ...customer(11, {
            company: "GRAFICA  EXEMPLO",
            phone: "+55 67 99123-4567",
          }),
          count: 1,
          lastReferralAt: latest,
        },
        {
          ...customer(12, { company: "Outra empresa" }),
          count: 4,
          lastReferralAt: new Date("2026-12-04T13:00:00Z"),
        },
        {
          ...customer(13, { phone: "(67) 99123-8765" }),
          count: 3,
          lastReferralAt: latest,
        },
      ]
    );

    expect(history.get(current.key)).toEqual({
      count: 3,
      lastReferralAt: latest,
    });
    expect(history.get("mubisys:20")).toBeUndefined();
  });

  it("libera um novo pedido 30 dias após a indicação, independentemente da virada do mês", () => {
    const history = {
      count: 1,
      lastReferralAt: new Date("2026-11-30T13:00:00Z"),
    };
    const availableAt = new Date("2026-12-30T13:00:00Z");

    expect(
      referralRequestBlockedUntil(history, new Date("2026-12-04T13:00:00Z"))
    ).toEqual(availableAt);
    expect(referralRequestBlockedUntil(history, availableAt)).toBeNull();
    expect(referralRequestBlockedUntil(undefined, availableAt)).toBeNull();
  });
});
