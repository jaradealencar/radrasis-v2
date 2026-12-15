import { describe, expect, it } from "vitest";
import { groupReferralCustomers, type ReferralCustomer } from "./crmReferralCustomers";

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
