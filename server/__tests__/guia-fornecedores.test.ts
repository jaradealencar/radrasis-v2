import { describe, expect, it } from "vitest";
import {
  calcularFornecedoresAtivos,
  calcularFornecedoresFallbackEstadosVazios,
  ordenarComDestaque,
  gerarMensagemWhatsAppComCidade,
  calcularFornecedoresPorProximidade,
  agruparPorEstadoCidade,
  MENSAGEM_WHATSAPP_PADRAO,
} from "../routers/guiaFornecedores";
import { calcularDistanciaHaversineKm } from "../utils/geolocalizacao";

// "Hoje" fixo para os testes: 21/09/2026 (mesma data desta sprint)
const HOJE = new Date(2026, 8, 21); // mês 0-indexado no Date nativo

type Linha = { empresa: string | null; cidade: string | null; estado: string | null; telefone: string | null; tipoOs: string | null; status: string | null; mes: number; ano: number };
const os = (p: Partial<Linha> & { empresa: string; mes: number; ano: number }): Linha => ({
  cidade: "Campo Grande", estado: "ms", telefone: "+5567999998888", tipoOs: "", status: "Entregue", ...p,
});

describe("calcularFornecedoresAtivos", () => {
  it("inclui quem tem 2+ O.S. válidas nos últimos 12 meses e comprou há no máximo 4 meses", () => {
    const linhas = [
      os({ empresa: "Grafica Sol", mes: 6, ano: 2026 }),
      os({ empresa: "Grafica Sol", mes: 8, ano: 2026 }), // há 1 mês — ativo
    ];
    const r = calcularFornecedoresAtivos(linhas, [], HOJE);
    expect(r.map(f => f.nome)).toEqual(["Grafica Sol"]);
    expect(r[0].origem).toBe("automatico");
  });

  it("exclui quem teve só 1 O.S. válida na janela de 12 meses", () => {
    const linhas = [os({ empresa: "Unica Compra", mes: 8, ano: 2026 })];
    expect(calcularFornecedoresAtivos(linhas, [], HOJE)).toHaveLength(0);
  });

  it("exclui quem tem 2+ compras mas sumiu há mais de 4 meses (a recência pesa mais que a contagem)", () => {
    // 21/09/2026 - 5 meses = abril/2026: gap de 5 meses, deveria sair
    const linhas = [
      os({ empresa: "Sumiu Ha Tempos", mes: 2, ano: 2026 }),
      os({ empresa: "Sumiu Ha Tempos", mes: 4, ano: 2026 }),
    ];
    expect(calcularFornecedoresAtivos(linhas, [], HOJE)).toHaveLength(0);
  });

  it("inclui no limite exato: última compra há 3 meses de gap (dentro dos 4), exclui com gap de 4", () => {
    const dentro = [
      os({ empresa: "No Limite Dentro", mes: 5, ano: 2026 }),
      os({ empresa: "No Limite Dentro", mes: 6, ano: 2026 }), // gap = 21/09 -> mês 6: 9-6=3
    ];
    const fora = [
      os({ empresa: "No Limite Fora", mes: 4, ano: 2026 }),
      os({ empresa: "No Limite Fora", mes: 5, ano: 2026 }), // gap = 9-5=4
    ];
    expect(calcularFornecedoresAtivos(dentro, [], HOJE).map(f => f.nome)).toEqual(["No Limite Dentro"]);
    expect(calcularFornecedoresAtivos(fora, [], HOJE)).toHaveLength(0);
  });

  it("não conta O.S. Cancelada, Retrabalho, Amostra ou Cortesia", () => {
    const linhas = [
      os({ empresa: "Tipos Invalidos", mes: 6, ano: 2026, status: "Cancelada" }),
      os({ empresa: "Tipos Invalidos", mes: 7, ano: 2026, tipoOs: "Retrabalho" }),
      os({ empresa: "Tipos Invalidos", mes: 8, ano: 2026, tipoOs: "Amostra" }),
      os({ empresa: "Tipos Invalidos", mes: 8, ano: 2026, tipoOs: "Cortesia" }),
      os({ empresa: "Tipos Invalidos", mes: 8, ano: 2026 }), // só esta é válida
    ];
    expect(calcularFornecedoresAtivos(linhas, [], HOJE)).toHaveLength(0);
  });

  it("respeita a janela rolante de 12 meses: compra de 13 meses atrás não conta para o total", () => {
    // 21/09/2026 - 13 meses = agosto/2025 (fora da janela); -11 meses = outubro/2025 (dentro)
    const linhas = [
      os({ empresa: "Antiga Demais", mes: 8, ano: 2025 }), // 13 meses atrás — fora
      os({ empresa: "Antiga Demais", mes: 8, ano: 2026 }), // recente — só 1 válida na janela
    ];
    expect(calcularFornecedoresAtivos(linhas, [], HOJE)).toHaveLength(0);
  });

  it("override 'excluir' tira um fornecedor que qualificaria", () => {
    const linhas = [
      os({ empresa: "Vai Sair", mes: 7, ano: 2026 }),
      os({ empresa: "Vai Sair", mes: 8, ano: 2026 }),
    ];
    const overrides = [{ empresaChave: "vai sair", empresaNome: "Vai Sair", acao: "excluir" as const, telefone: null, cidade: null, estado: null }];
    expect(calcularFornecedoresAtivos(linhas, overrides, HOJE)).toHaveLength(0);
  });

  it("override 'incluir' força um fornecedor que não tem nenhuma O.S., com dados manuais", () => {
    const overrides = [{
      empresaChave: "parceiro estrategico", empresaNome: "Parceiro Estratégico", acao: "incluir" as const,
      telefone: "5567988887777", cidade: "Dourados", estado: "ms",
    }];
    const r = calcularFornecedoresAtivos([], overrides, HOJE);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ nome: "Parceiro Estratégico", cidade: "Dourados", estado: "MS", telefone: "5567988887777", origem: "manual" });
  });

  it("override 'incluir' também funciona para quem JÁ tem O.S. mas não qualificaria sozinho", () => {
    const linhas = [os({ empresa: "Comprou Uma Vez", mes: 8, ano: 2026, cidade: "Corumbá", estado: "ms" })];
    const overrides = [{ empresaChave: "comprou uma vez", empresaNome: "Comprou Uma Vez", acao: "incluir" as const, telefone: null, cidade: null, estado: null }];
    const r = calcularFornecedoresAtivos(linhas, overrides, HOJE);
    expect(r).toHaveLength(1);
    // sem telefone/cidade manuais no override, usa o que veio da última O.S.
    expect(r[0]).toMatchObject({ nome: "Comprou Uma Vez", cidade: "Corumbá", estado: "MS" });
  });

  it("rejeita telefone placeholder (DDD 00) mesmo com a empresa qualificando", () => {
    const linhas = [
      os({ empresa: "Telefone Falso", mes: 7, ano: 2026, telefone: "+55 (00) 00000-0000" }),
      os({ empresa: "Telefone Falso", mes: 8, ano: 2026, telefone: "+55 (00) 00000-0000" }),
    ];
    const r = calcularFornecedoresAtivos(linhas, [], HOJE);
    expect(r).toHaveLength(1);
    expect(r[0].telefone).toBeNull();
  });

  it("usa o telefone da O.S. mais recente que tiver número quando a última O.S. veio sem contato", () => {
    const linhas = [
      os({ empresa: "Sem Contato Na Ultima", mes: 6, ano: 2026, telefone: "5567911112222" }),
      os({ empresa: "Sem Contato Na Ultima", mes: 7, ano: 2026, telefone: "5567933334444" }),
      os({ empresa: "Sem Contato Na Ultima", mes: 8, ano: 2026, telefone: null }),
    ];
    const r = calcularFornecedoresAtivos(linhas, [], HOJE);
    expect(r[0].telefone).toBe("5567933334444");
  });

  it("telefone digitado à mão no ajuste vale mais que o do histórico", () => {
    const linhas = [
      os({ empresa: "Corrigida", mes: 7, ano: 2026, telefone: "5567911112222" }),
      os({ empresa: "Corrigida", mes: 8, ano: 2026, telefone: "5567911112222" }),
    ];
    const overrides = [{ empresaChave: "corrigida", empresaNome: "Corrigida", acao: "incluir" as const, telefone: "(67) 98888-7777", cidade: null, estado: null }];
    const r = calcularFornecedoresAtivos(linhas, overrides, HOJE);
    expect(r[0].telefone).toBe("67988887777");
  });

  it('exclui "Mubis" e outras contas administrativas mesmo com 2+ compras', () => {
    for (const nome of ["Mubis", "Cliente Diversos", "Cliente Teste Contratos"]) {
      const linhas = [os({ empresa: nome, mes: 7, ano: 2026 }), os({ empresa: nome, mes: 8, ano: 2026 })];
      expect(calcularFornecedoresAtivos(linhas, [], HOJE)).toHaveLength(0);
    }
  });

  it("junta variações de grafia do mesmo nome (maiúsculas/minúsculas) num só fornecedor, usando a mais frequente", () => {
    const linhas = [
      os({ empresa: "grafica sol", mes: 6, ano: 2026 }),
      os({ empresa: "GRAFICA SOL", mes: 7, ano: 2026 }),
      os({ empresa: "GRAFICA SOL", mes: 8, ano: 2026 }),
    ];
    const r = calcularFornecedoresAtivos(linhas, [], HOJE);
    expect(r).toHaveLength(1);
    expect(r[0].nome).toBe("GRAFICA SOL");
  });
});

describe("ordenarComDestaque", () => {
  const f = (nome: string, pedidosJanela: number, destaqueForcado = false) =>
    ({ nome, cidade: "Campo Grande", telefone: null, whatsapp: null, pedidosJanela, destaqueForcado });

  it("com 1 só fornecedor na cidade, não dá troféu", () => {
    const r = ordenarComDestaque([f("Solo", 5)]);
    expect(r).toEqual([{ nome: "Solo", cidade: "Campo Grande", telefone: null, whatsapp: null }]);
  });

  it("ordena a lista inteira por pedidos decrescente, não só o 1º lugar", () => {
    const r = ordenarComDestaque([f("Poucos", 2), f("Muitos", 10), f("Medio", 5)]);
    expect(r.map(x => x.nome)).toEqual(["Muitos", "Medio", "Poucos"]);
    expect(r[0].destaque).toBe(true);
    expect(r[1].destaque).toBeUndefined();
  });

  it("empate no topo não dá troféu a ninguém, mas mantém a ordem por pedidos", () => {
    const r = ordenarComDestaque([f("Empate A", 5), f("Empate B", 5), f("Atras", 1)]);
    expect(r.every(x => !x.destaque)).toBe(true);
    expect(r.map(x => x.nome)).toEqual(["Empate A", "Empate B", "Atras"]);
  });

  it("destaqueForcado vence mesmo tendo menos pedidos que outro fornecedor", () => {
    const r = ordenarComDestaque([f("Mais Pedidos", 20), f("Forcado", 1, true), f("Terceiro", 5)]);
    expect(r.map(x => x.nome)).toEqual(["Forcado", "Mais Pedidos", "Terceiro"]);
    expect(r[0].destaque).toBe(true);
    expect(r[1].destaque).toBeUndefined();
  });
});

describe("calcularFornecedoresFallbackEstadosVazios", () => {
  it("inclui quem comprou só 1 vez quando o estado não tem ninguém qualificado", () => {
    const linhas = [os({ empresa: "Compra Unica MS", mes: 8, ano: 2026 })];
    const primario = calcularFornecedoresAtivos(linhas, [], HOJE); // vazio: só 1 compra
    expect(primario).toHaveLength(0);
    const fallback = calcularFornecedoresFallbackEstadosVazios(linhas, [], primario, HOJE);
    expect(fallback.map(f => f.nome)).toEqual(["Compra Unica MS"]);
    expect(fallback[0].origem).toBe("fallback_estado");
  });

  it("não duplica nem preenche fallback quando o estado já tem alguém qualificado", () => {
    const linhas = [
      os({ empresa: "Qualificado MS", mes: 7, ano: 2026 }),
      os({ empresa: "Qualificado MS", mes: 8, ano: 2026 }),
      os({ empresa: "Compra Unica MS", mes: 8, ano: 2026 }),
    ];
    const primario = calcularFornecedoresAtivos(linhas, [], HOJE);
    expect(primario.map(f => f.nome)).toEqual(["Qualificado MS"]);
    const fallback = calcularFornecedoresFallbackEstadosVazios(linhas, [], primario, HOJE);
    expect(fallback).toHaveLength(0);
  });

  it("respeita override 'excluir' mesmo no fallback", () => {
    const linhas = [os({ empresa: "Excluido MS", mes: 8, ano: 2026 })];
    const overrides = [{ empresaChave: "excluido ms", acao: "excluir" as const }];
    const fallback = calcularFornecedoresFallbackEstadosVazios(linhas, overrides, [], HOJE);
    expect(fallback).toHaveLength(0);
  });

  it("não inclui quem não teve nenhuma compra dentro da janela de 12 meses", () => {
    const linhas = [os({ empresa: "Antiga MS", mes: 8, ano: 2025 })]; // 13 meses atrás — fora
    const fallback = calcularFornecedoresFallbackEstadosVazios(linhas, [], [], HOJE);
    expect(fallback).toHaveLength(0);
  });
});

describe("gerarMensagemWhatsAppComCidade", () => {
  it("injeta a cidade e estado na frase padrão de forma natural", () => {
    const msg = gerarMensagemWhatsAppComCidade(MENSAGEM_WHATSAPP_PADRAO, "Limeira", "SP");
    expect(msg).toContain("Sou de Limeira/SP e preciso de um orçamento de letreiro");
    expect(msg).toContain("Letreiros Express");
  });

  it("substitui placeholder {{cidade}} se presente no template", () => {
    const template = "Olá! Vim pelo Guia da Letreiros Express. Moro em {{cidade}} e quero um orçamento.";
    const msg = gerarMensagemWhatsAppComCidade(template, "Campinas", "SP");
    expect(msg).toBe("Olá! Vim pelo Guia da Letreiros Express. Moro em Campinas/SP e quero um orçamento.");
  });
});

describe("calcularDistanciaHaversineKm", () => {
  it("calcula 0 km para o mesmo ponto", () => {
    expect(calcularDistanciaHaversineKm(-23.55, -46.63, -23.55, -46.63)).toBe(0);
  });

  it("calcula distância real aproximada entre São Paulo e Campinas (~85-95 km)", () => {
    // São Paulo: -23.5475, -46.6361 | Campinas: -22.9056, -47.0608
    const d = calcularDistanciaHaversineKm(-23.5475, -46.6361, -22.9056, -47.0608);
    expect(d).toBeGreaterThan(80);
    expect(d).toBeLessThan(100);
  });
});

describe("calcularFornecedoresPorProximidade", () => {
  const fornecedoresBase = [
    {
      chave: "empresa-campinas",
      nome: "Empresa Campinas",
      cidade: "Campinas",
      estado: "SP",
      telefone: "19999990001",
      origem: "automatico" as const,
      pedidosJanela: 10,
      destaqueForcado: false,
    },
    {
      chave: "empresa-sao-paulo",
      nome: "Empresa São Paulo",
      cidade: "São Paulo",
      estado: "SP",
      telefone: "11999990002",
      origem: "automatico" as const,
      pedidosJanela: 5,
      destaqueForcado: false,
    },
    {
      chave: "empresa-rio",
      nome: "Empresa Rio",
      cidade: "Rio de Janeiro",
      estado: "RJ",
      telefone: "21999990003",
      origem: "automatico" as const,
      pedidosJanela: 8,
      destaqueForcado: false,
    },
    {
      chave: "empresa-manaus",
      nome: "Empresa Manaus",
      cidade: "Manaus",
      estado: "AM",
      telefone: "92999990004",
      origem: "automatico" as const,
      pedidosJanela: 12,
      destaqueForcado: false,
    },
  ];

  it("ordena fornecedores do mais próximo ao mais distante dentro do raio de 300 km", () => {
    // Cliente em Sumaré/SP (muito perto de Campinas, ~20 km, e de SP ~100 km)
    const cliente = { cidade: "Sumaré", uf: "SP", lat: -22.8211, lng: -47.2667 };
    const r = calcularFornecedoresPorProximidade(fornecedoresBase, cliente, MENSAGEM_WHATSAPP_PADRAO, 300);

    expect(r.houveNoRaio).toBe(true);
    expect(r.fornecedores.length).toBeGreaterThanOrEqual(2);
    // Campinas é mais perto de Sumaré que São Paulo
    expect(r.fornecedores[0].nome).toBe("Empresa Campinas");
    expect(r.fornecedores[1].nome).toBe("Empresa São Paulo");
    expect(r.fornecedores[0].distanciaKm).toBeLessThan(r.fornecedores[1].distanciaKm);
    expect(r.fornecedores[0].whatsapp).toContain("Sumar%C3%A9%2FSP");
  });

  it("quando não há ninguém no raio de 300 km, retorna exatamente os 2 mais próximos", () => {
    // Cliente em Boa Vista/RR (distante de todas, a mais próxima é Manaus ~660 km, depois Rio/SP/Campinas > 3000 km)
    const cliente = { cidade: "Boa Vista", uf: "RR", lat: 2.8235, lng: -60.6758 };
    const r = calcularFornecedoresPorProximidade(fornecedoresBase, cliente, MENSAGEM_WHATSAPP_PADRAO, 300);

    expect(r.houveNoRaio).toBe(false);
    expect(r.totalNoRaio).toBe(0);
    // Regra explícita do Daniel: "para aqueles que não tem ninguém dentro de 300km, o sistema indica os dois contatos mais próximos, nao importa distância"
    expect(r.fornecedores).toHaveLength(2);
    expect(r.fornecedores[0].nome).toBe("Empresa Manaus"); // ~660 km
    expect(r.fornecedores[0].distanciaKm).toBeGreaterThan(300);
    expect(r.fornecedores[1].distanciaKm).toBeGreaterThan(r.fornecedores[0].distanciaKm);
  });

  it("expõe no perfil por CEP todos os dados preenchidos no questionário", () => {
    const fornecedor = {
      chave: "grafica-perfil",
      nome: "Gráfica Perfil Completo",
      cidade: "Campinas",
      estado: "SP",
      telefone: "19911112222",
      origem: "automatico" as const,
      pedidosJanela: 3,
      destaqueForcado: false,
    };
    const questionario = {
      logoUrl: "https://exemplo.test/logo.png",
      atendeCidadesVizinhas: true,
      raioAtendimentoKm: 180,
      cidadesAtendidas: "Campinas, Sumaré e região",
      produtos: JSON.stringify(["Letreiros", "Rótulos e etiquetas"]),
      outrosProdutos: JSON.stringify(["Corte a laser"]),
      telefoneContato: "(19) 3333-4444",
      whatsapp: "(19) 98888-7777",
      instagram: "@graficaperfil",
      site: "https://graficaperfil.test",
      descricao: "Impressão e comunicação visual sob medida.",
    };
    const resultado = calcularFornecedoresPorProximidade(
      [fornecedor],
      { cidade: "Campinas", uf: "SP", lat: -22.9056, lng: -47.0608 },
      "Contato pelo guia",
      300,
      new Map([[fornecedor.chave, questionario]]),
    );

    expect(resultado.fornecedores[0]).toMatchObject({
      logoUrl: questionario.logoUrl,
      atendeCidadesVizinhas: true,
      raioAtendimentoKm: 180,
      cidadesAtendidas: questionario.cidadesAtendidas,
      produtos: ["Letreiros", "Rótulos e etiquetas"],
      outrosProdutos: ["Corte a laser"],
      telefoneContato: questionario.telefoneContato,
      whatsappContato: questionario.whatsapp,
      instagram: questionario.instagram,
      site: questionario.site,
      descricao: questionario.descricao,
    });
    expect(resultado.fornecedores[0].whatsapp).toContain("https://wa.me/5519988887777");
  });
});

describe("perfil público do fornecedor", () => {
  it("inclui todos os campos do questionário na lista pública por cidade", () => {
    const fornecedor = {
      chave: "grafica-perfil",
      nome: "Gráfica Perfil Completo",
      cidade: "Campinas",
      estado: "SP",
      telefone: "19911112222",
      origem: "automatico" as const,
      pedidosJanela: 3,
      destaqueForcado: false,
    };
    const questionario = {
      logoUrl: "https://exemplo.test/logo.png",
      atendeCidadesVizinhas: true,
      raioAtendimentoKm: 180,
      cidadesAtendidas: "Campinas, Sumaré e região",
      produtos: JSON.stringify(["Letreiros", "Rótulos e etiquetas"]),
      outrosProdutos: JSON.stringify(["Corte a laser"]),
      telefoneContato: "(19) 3333-4444",
      whatsapp: "(19) 98888-7777",
      instagram: "@graficaperfil",
      site: "https://graficaperfil.test",
      descricao: "Impressão e comunicação visual sob medida.",
    };
    const guia = agruparPorEstadoCidade(
      [fornecedor],
      "Contato pelo guia",
      new Map([[fornecedor.chave, questionario]]),
    );
    const perfil = guia.estados[0].cidades[0].fornecedores[0];

    expect(perfil).toMatchObject({
      logoUrl: questionario.logoUrl,
      atendeCidadesVizinhas: true,
      raioAtendimentoKm: 180,
      cidadesAtendidas: questionario.cidadesAtendidas,
      produtos: ["Letreiros", "Rótulos e etiquetas"],
      outrosProdutos: ["Corte a laser"],
      telefoneContato: questionario.telefoneContato,
      whatsappContato: questionario.whatsapp,
      instagram: questionario.instagram,
      site: questionario.site,
      descricao: questionario.descricao,
    });
    expect(perfil.whatsapp).toContain("https://wa.me/5519988887777");
  });
});
