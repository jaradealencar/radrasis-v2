import crypto from "crypto";
import { proxyboxWhatsappConfigurado, validarNumerosWhatsapp as consultarNumerosWhatsapp } from "../integrations/whatsapp-number-check";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, gte, inArray, lte, ne, sql } from "drizzle-orm";
import { router, publicProcedure, protectedProcedure } from "../_core/trpc";
import { getDb } from "../db/db";
import {
  historicoOs, guiaFornecedoresCliques, guiaFornecedoresCliqueEventos, guiaFornecedoresVisitas,
  guiaFornecedoresOverrides, guiaFornecedoresConfig, guiaFornecedoresQuestionarios, guiaFornecedoresRelatorioStatus, municipiosBrasil,
  campanhasWhatsappDisparoItens, mubisysClientesCache,
} from "../../drizzle/schema";
import { isOsNormalDb, normalizeEmpresaKey, isClienteNovoPorRecencia, formatarLinkWhatsApp } from "./performanceComercial";
import { planoBackfillTelefone, completarTelefonesJanela, janelaValida } from "../sync/telefone-historico";
import {
  obterCoordenadasMunicipio,
  normalizarChaveMunicipio,
  calcularDistanciaHaversineKm,
  consultarDadosCep,
  type ResultadoConsultaCep,
} from "../utils/geolocalizacao";
import { storagePut } from "../db/storage";
import { uploadThingToken } from "../_core/uploadthing-token";
import { normalizarTelefone } from "../../shared/campanhas-whatsapp";
import { sincronizarClientesLote } from "../sync/clientes-mubisys";
import {
  ABRANGENCIAS_ATENDIMENTO,
  MODALIDADES_ATENDIMENTO,
  type AbrangenciaAtendimento,
  type ModalidadeAtendimento,
} from "../../shared/guia-fornecedores";

/**
 * Guia de Fornecedores — página pública (sem login) que indica a consumidor final os clientes
 * da Letreiros Express que compraram 2+ vezes nos últimos 12 meses e continuam ativos.
 * Servida em dois lugares que consomem este MESMO router:
 *  - client/src/pages/comercial/GuiaFornecedores.tsx — aba interna (protegida) para o Daniel
 *    gerenciar (ver estatísticas, incluir/excluir manualmente).
 *  - o site público do guia (client/public/guia/), servido pelo próprio app no domínio
 *    acheigrafica.com, para os clientes finais (sem acesso ao radrasis).
 *
 * REGRA DE NEGÓCIO (nome de referência: "Guia de Fornecedores — critério de ativo", distinta
 * da "Lógica do Cliente Novo e Reativado" de 6 meses usada no Performance Comercial — aqui o
 * limite de inatividade é 4 meses, escolha deliberada do Daniel em 21/09/2026, não usar
 * MESES_INATIVIDADE_PARA_NOVO por engano):
 *   um fornecedor aparece no guia se (a) teve 2+ O.S. válidas nos últimos 12 meses corridos
 *   (rolante, não ano civil — recalculado a cada consulta) E (b) a última O.S. válida foi há
 *   no máximo 4 meses. A condição (b) pesa mais: um fornecedor com 5 compras só que a última
 *   foi há 5 meses SAI do guia mesmo assim.
 *
 * FALLBACK PARA ESTADOS VAZIOS (28/09/2026, ver `calcularFornecedoresFallbackEstadosVazios`):
 *   em estados onde NINGUÉM qualifica pela regra acima, entra quem teve 1+ O.S. válida nos
 *   últimos 12 meses (sem exigir recência de 4 meses) — só para não deixar o estado sem
 *   nenhuma indicação. Reavaliado a cada consulta: assim que um fornecedor qualificar pela
 *   regra normal naquele estado, o fallback some sozinho ali.
 */

const MESES_JANELA_CONTAGEM = 12;
const MESES_LIMITE_INATIVIDADE = 4;

/** Texto padrão do botão de WhatsApp — o "*negrito*" é a sintaxe de formatação do próprio
 * WhatsApp (renderiza em negrito no app), não é markdown a converter aqui. Editável pela aba
 * interna (guiaFornecedoresConfig); isto é só o valor inicial da linha única da tabela. */
export const MENSAGEM_WHATSAPP_PADRAO =
  "Olá, vim pela lista de indicações da *Letreiros Express*. Preciso de um orçamento de letreiro.";

/** Template do relatório mensal — o Daniel copia/manda para cada fornecedor avisando quantas
 * indicações recebeu no mês. `{{quantidade}}` e `{{mes}}` são substituídos na tela (client). */
export const MENSAGEM_RELATORIO_MENSAL_PADRAO =
  "Olá! Aqui é a equipe da *Letreiros Express*. 🙌\n\n" +
  "Em {{mes}}, enviamos *{{quantidade}}* indicação(ões) de cliente para você através do nosso Guia de Fornecedores.\n\n" +
  "Seguimos firmes nessa parceria para elevar a qualidade do atendimento e trazer mais clientes até você. Qualquer coisa, estamos à disposição!";

// Contas administrativas/teste do MubiSys, não são clientes de verdade — mesma descoberta de
// 19-21/09/2026 (e-mail "@@@", CNPJ "aa", contato = nome da própria conta).
const CONTAS_NAO_SAO_FORNECEDORES = new Set(["mubis", "cliente diversos", "cliente teste contratos"]);

/** "+55 (00) 00000-0000" tem 13 dígitos e passaria despercebido por uma checagem só de
 * tamanho — descoberta em 19/09/2026 processando o cadastro de clientes manual; mantido aqui
 * como guarda geral porque o mesmo padrão de placeholder pode aparecer no cliente_contato
 * bruto da API MubiSys. */
function pareceTelefonePlaceholder(digitos: string): boolean {
  const semDDI = digitos.length >= 12 && digitos.startsWith("55") ? digitos.slice(2) : digitos;
  const ddd = semDDI.slice(0, 2);
  const resto = semDDI.slice(2);
  if (ddd === "00") return true;
  if (/^0+$/.test(resto)) return true;
  if (new Set(resto.split("")).size === 1) return true;
  return false;
}

function telefoneValido(tel: string | null | undefined): string | null {
  if (!tel) return null;
  const digitos = tel.replace(/\D/g, "").replace(/^0+/, "");
  if (digitos.length < 10 || digitos.length > 13) return null;
  if (pareceTelefonePlaceholder(digitos)) return null;
  return digitos;
}

const CONECTIVOS_CIDADE = new Set(["de", "da", "do", "das", "dos", "e"]);
function titleCase(s: string): string {
  return s.toLowerCase().split(" ")
    .map((p, i) => (i > 0 && CONECTIVOS_CIDADE.has(p) ? p : p.replace(/(^|-)([a-zà-ú])/g, (_, sep, c) => sep + c.toUpperCase())))
    .join(" ");
}
function chaveSemAcento(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

const COBERTURAS_PERSISTIDAS: Record<Exclude<AbrangenciaAtendimento, "cidade" | "raio">, Record<ModalidadeAtendimento, string>> = {
  estado: {
    com_instalacao: "__guia_estado_com_instalacao__",
    sem_instalacao: "__guia_estado_sem_instalacao__",
    ambos: "__guia_estado_ambos__",
  },
  brasil: {
    com_instalacao: "__guia_brasil_com_instalacao__",
    sem_instalacao: "__guia_brasil_sem_instalacao__",
    ambos: "__guia_brasil_ambos__",
  },
};

function lerCoberturaPersistida(cidadesAtendidas: string | null | undefined): {
  abrangenciaAtendimento: AbrangenciaAtendimento | null;
  modalidadeAtendimento: ModalidadeAtendimento | null;
} {
  const texto = chaveSemAcento(cidadesAtendidas ?? "");
  for (const abrangencia of ["estado", "brasil"] as const) {
    for (const modalidade of MODALIDADES_ATENDIMENTO) {
      if (texto === chaveSemAcento(COBERTURAS_PERSISTIDAS[abrangencia][modalidade])) {
        return { abrangenciaAtendimento: abrangencia, modalidadeAtendimento: modalidade };
      }
    }
  }
  if (texto === "todascidadesdoms" || texto === "todascidadesdematogrossodosul") {
    return { abrangenciaAtendimento: "estado", modalidadeAtendimento: "ambos" };
  }
  return { abrangenciaAtendimento: null, modalidadeAtendimento: null };
}

function obterAbrangenciaAtendimento(
  questionario: { atendeCidadesVizinhas?: boolean | null; cidadesAtendidas?: string | null } | null | undefined,
): AbrangenciaAtendimento {
  const persistida = lerCoberturaPersistida(questionario?.cidadesAtendidas);
  if (persistida.abrangenciaAtendimento) return persistida.abrangenciaAtendimento;
  return questionario?.atendeCidadesVizinhas ? "raio" : "cidade";
}

function obterModalidadeAtendimento(
  questionario: { cidadesAtendidas?: string | null } | null | undefined,
): ModalidadeAtendimento | null {
  return lerCoberturaPersistida(questionario?.cidadesAtendidas).modalidadeAtendimento;
}

function textoCidadesAtendidas(questionario: { cidadesAtendidas?: string | null } | null | undefined): string | null {
  if (!questionario?.cidadesAtendidas || lerCoberturaPersistida(questionario.cidadesAtendidas).abrangenciaAtendimento) return null;
  return questionario.cidadesAtendidas;
}

function salvarCamposAbrangencia(
  abrangencia: AbrangenciaAtendimento,
  modalidade: ModalidadeAtendimento | null | undefined,
): { atendeCidadesVizinhas: boolean; raioAtendimentoKm: number | null; cidadesAtendidas: string | null } {
  if (abrangencia === "raio") {
    return { atendeCidadesVizinhas: true, raioAtendimentoKm: 300, cidadesAtendidas: null };
  }
  if (abrangencia === "estado" || abrangencia === "brasil") {
    return {
      atendeCidadesVizinhas: false,
      raioAtendimentoKm: null,
      cidadesAtendidas: COBERTURAS_PERSISTIDAS[abrangencia][modalidade ?? "ambos"],
    };
  }
  return { atendeCidadesVizinhas: false, raioAtendimentoKm: null, cidadesAtendidas: null };
}

const ESTADOS_NOME: Record<string, string> = {
  AC: "Acre", AL: "Alagoas", AP: "Amapá", AM: "Amazonas", BA: "Bahia", CE: "Ceará",
  DF: "Distrito Federal", ES: "Espírito Santo", GO: "Goiás", MA: "Maranhão", MT: "Mato Grosso",
  MS: "Mato Grosso do Sul", MG: "Minas Gerais", PA: "Pará", PB: "Paraíba", PR: "Paraná",
  PE: "Pernambuco", PI: "Piauí", RJ: "Rio de Janeiro", RN: "Rio Grande do Norte",
  RS: "Rio Grande do Sul", RO: "Rondônia", RR: "Roraima", SC: "Santa Catarina",
  SP: "São Paulo", SE: "Sergipe", TO: "Tocantins",
};

interface FornecedorCalculado {
  chave: string;
  nome: string;
  cidade: string;
  estado: string;
  cidadeBase?: string;
  estadoBase?: string;
  telefone: string | null;
  origem: "automatico" | "manual" | "fallback_estado";
  /** Nº de O.S. válidas na janela rolante de 12 meses — mesma contagem usada para qualificar o
   * fornecedor (`qtdJanela`). Usado só para decidir o troféu de "mais procurada" por cidade
   * (ver `agruparPorEstadoCidade`); nunca exposto cru na lista pública. */
  pedidosJanela: number;
  /** Override manual: força este fornecedor a vencer o troféu na cidade dele, ignorando a
   * contagem de pedidos — ver coluna `destaqueForcado` em `guiaFornecedoresOverrides`. */
  destaqueForcado: boolean;
}

/** Monta a lista de fornecedores ativos: calcula a partir de historico_os e aplica os
 * overrides manuais (incluir força a entrada mesmo sem qualificar; excluir tira mesmo
 * qualificando). Função pura — sem I/O — para poder testar a regra isoladamente. */
export function calcularFornecedoresAtivos(
  linhas: Array<{ empresa: string | null; cidade: string | null; estado: string | null; telefone: string | null; tipoOs: string | null; status: string | null; mes: number; ano: number }>,
  overrides: Array<{ empresaChave: string; empresaNome: string; acao: "incluir" | "excluir"; telefone: string | null; cidade: string | null; estado: string | null; destaqueForcado?: boolean }>,
  hoje: Date = new Date(),
): FornecedorCalculado[] {
  const mesAtual = hoje.getMonth() + 1, anoAtual = hoje.getFullYear();
  // Início da janela rolante de 12 meses (inclui o mês corrente parcial)
  const inicioJanela = anoAtual * 12 + mesAtual - (MESES_JANELA_CONTAGEM - 1);

  type Grupo = {
    nomes: Map<string, number>; qtdJanela: number;
    ultima: { mes: number; ano: number; cidade: string; estado: string } | null;
    // Telefone da O.S. mais recente que tem um número utilizável — nem toda O.S. traz contato,
    // então não dá para depender só da última.
    telefoneRecente: { chaveMes: number; tel: string } | null;
  };
  const porCliente = new Map<string, Grupo>();

  for (const l of linhas) {
    if (!isOsNormalDb(l)) continue;
    const nome = (l.empresa ?? "").trim();
    if (!nome) continue;
    const chave = normalizeEmpresaKey(nome);
    if (CONTAS_NAO_SAO_FORNECEDORES.has(chave)) continue;

    if (!porCliente.has(chave)) porCliente.set(chave, { nomes: new Map(), qtdJanela: 0, ultima: null, telefoneRecente: null });
    const g = porCliente.get(chave)!;
    g.nomes.set(nome, (g.nomes.get(nome) ?? 0) + 1);

    const chaveMes = l.ano * 12 + l.mes;
    if (chaveMes >= inicioJanela) g.qtdJanela++;
    if (!g.ultima || chaveMes > g.ultima.ano * 12 + g.ultima.mes) {
      g.ultima = { mes: l.mes, ano: l.ano, cidade: l.cidade ?? "", estado: (l.estado ?? "").toUpperCase() };
    }
    const tel = telefoneValido(l.telefone);
    if (tel && (!g.telefoneRecente || chaveMes > g.telefoneRecente.chaveMes)) g.telefoneRecente = { chaveMes, tel };
  }

  const porOverride = new Map(overrides.map(o => [o.empresaChave, o]));
  const resultado: FornecedorCalculado[] = [];

  for (const [chave, g] of porCliente) {
    const override = porOverride.get(chave);
    if (override?.acao === "excluir") continue;

    const ativo = g.ultima ? !isClienteNovoPorRecencia({ mes: g.ultima.mes, ano: g.ultima.ano }, mesAtual, anoAtual, MESES_LIMITE_INATIVIDADE) : false;
    const qualifica = g.qtdJanela >= 2 && ativo;
    if (!qualifica && override?.acao !== "incluir") continue;

    const nomeDisplay = [...g.nomes.entries()].sort((a, b) => b[1] - a[1])[0][0];
    resultado.push({
      chave,
      nome: nomeDisplay,
      cidade: override?.cidade || g.ultima?.cidade || "",
      estado: (override?.estado || g.ultima?.estado || "").toUpperCase(),
      telefone: telefoneValido(override?.telefone) ?? g.telefoneRecente?.tel ?? null,
      origem: qualifica ? "automatico" : "manual",
      pedidosJanela: g.qtdJanela,
      destaqueForcado: override?.destaqueForcado ?? false,
    });
  }

  // Fornecedores incluídos manualmente que não têm NENHUMA O.S. no período consultado
  // (chave nem aparece em porCliente) — ex.: parceiro estratégico que não compra com frequência.
  for (const o of overrides) {
    if (o.acao !== "incluir" || porCliente.has(o.empresaChave)) continue;
    resultado.push({
      chave: o.empresaChave, nome: o.empresaNome,
      cidade: o.cidade || "", estado: (o.estado || "").toUpperCase(),
      telefone: telefoneValido(o.telefone), origem: "manual",
      pedidosJanela: 0,
      destaqueForcado: o.destaqueForcado ?? false,
    });
  }

  return resultado;
}

/** Preenche estados onde NENHUM fornecedor qualifica pela regra normal (2+ compras/12m e ativo
 * há no máximo 4 meses) com clientes que compraram ao menos 1 vez na janela de 12 meses —
 * decisão do Daniel em 28/09/2026 para o guia não ficar "vazio" em estados onde a cobertura
 * ainda é fraca, mesmo sabendo que esses fornecedores são uma indicação mais fraca que os
 * qualificados normalmente. Recalculado a cada consulta (sem cache): se um fornecedor passar a
 * qualificar pela regra normal nesse estado, o estado deixa de estar "vazio" e a função para de
 * devolver fallback para ele automaticamente — não precisa de intervenção manual. Função pura,
 * separada de `calcularFornecedoresAtivos` de propósito: a regra normal (e os testes que a
 * cobrem) não muda em nada; isto é só um complemento aplicado por cima do resultado dela. */
export function calcularFornecedoresFallbackEstadosVazios(
  linhas: Array<{ empresa: string | null; cidade: string | null; estado: string | null; telefone: string | null; tipoOs: string | null; status: string | null; mes: number; ano: number }>,
  overrides: Array<{ empresaChave: string; acao: "incluir" | "excluir" }>,
  resultadoPrimario: FornecedorCalculado[],
  hoje: Date = new Date(),
): FornecedorCalculado[] {
  const estadosComFornecedor = new Set(resultadoPrimario.filter(f => f.estado).map(f => f.estado));
  const jaIncluidos = new Set(resultadoPrimario.map(f => f.chave));
  const porOverride = new Map(overrides.map(o => [o.empresaChave, o]));

  const mesAtual = hoje.getMonth() + 1, anoAtual = hoje.getFullYear();
  const inicioJanela = anoAtual * 12 + mesAtual - (MESES_JANELA_CONTAGEM - 1);

  type Grupo = {
    nomes: Map<string, number>; qtdJanela: number;
    ultima: { mes: number; ano: number; cidade: string; estado: string } | null;
    telefoneRecente: { chaveMes: number; tel: string } | null;
  };
  const porCliente = new Map<string, Grupo>();

  for (const l of linhas) {
    if (!isOsNormalDb(l)) continue;
    const nome = (l.empresa ?? "").trim();
    if (!nome) continue;
    const chave = normalizeEmpresaKey(nome);
    if (CONTAS_NAO_SAO_FORNECEDORES.has(chave)) continue;
    if (jaIncluidos.has(chave)) continue;
    if (porOverride.get(chave)?.acao === "excluir") continue;

    if (!porCliente.has(chave)) porCliente.set(chave, { nomes: new Map(), qtdJanela: 0, ultima: null, telefoneRecente: null });
    const g = porCliente.get(chave)!;
    g.nomes.set(nome, (g.nomes.get(nome) ?? 0) + 1);

    const chaveMes = l.ano * 12 + l.mes;
    if (chaveMes >= inicioJanela) g.qtdJanela++;
    if (!g.ultima || chaveMes > g.ultima.ano * 12 + g.ultima.mes) {
      g.ultima = { mes: l.mes, ano: l.ano, cidade: l.cidade ?? "", estado: (l.estado ?? "").toUpperCase() };
    }
    const tel = telefoneValido(l.telefone);
    if (tel && (!g.telefoneRecente || chaveMes > g.telefoneRecente.chaveMes)) g.telefoneRecente = { chaveMes, tel };
  }

  const resultado: FornecedorCalculado[] = [];
  for (const [chave, g] of porCliente) {
    if (g.qtdJanela < 1) continue;
    const estado = (g.ultima?.estado || "").toUpperCase();
    if (!estado || estadosComFornecedor.has(estado)) continue;

    const nomeDisplay = [...g.nomes.entries()].sort((a, b) => b[1] - a[1])[0][0];
    resultado.push({
      chave, nome: nomeDisplay,
      cidade: g.ultima?.cidade || "", estado,
      telefone: g.telefoneRecente?.tel ?? null,
      origem: "fallback_estado",
      pedidosJanela: g.qtdJanela,
      destaqueForcado: false,
    });
  }

  return resultado;
}

export interface FornecedorGuia {
  nome: string;
  cidade: string;
  telefone: string | null;
  whatsapp: string | null;
  cidadeBase?: string;
  estadoBase?: string;
  abrangenciaAtendimento?: AbrangenciaAtendimento;
  modalidadeAtendimento?: ModalidadeAtendimento | null;
  /** Compatibilidade com consumidores antigos do site que só conhecem a cobertura de MS. */
  atendeTodoMs?: boolean;
  /** true = fornecedor com mais pedidos na cidade nos últimos 12 meses ("mais procurada"),
   * exibido em destaque (troféu, topo da lista). Só marcado quando há 2+ fornecedores na
   * mesma cidade e não há empate no topo — nunca expõe a quantidade em si (ver `pedidosJanela`
   * em `FornecedorCalculado`). */
  destaque?: boolean;
  // Campos enriquecidos pelo questionário de parceiros:
  logoUrl?: string | null;
  atendeCidadesVizinhas?: boolean;
  raioAtendimentoKm?: number | null;
  cidadesAtendidas?: string | null;
  produtos?: string[];
  outrosProdutos?: string[];
  telefoneContato?: string | null;
  whatsappContato?: string | null;
  instagram?: string | null;
  site?: string | null;
  descricao?: string | null;
}
export interface CidadeGuia {
  cidade: string;
  lat?: number | null;
  lng?: number | null;
  fornecedores: FornecedorGuia[];
}
export interface EstadoGuia {
  uf: string;
  nome: string;
  total: number;
  cidades: CidadeGuia[];
}
export interface GuiaFornecedoresResultado {
  geradoEm: string;
  totalFornecedores: number;
  estados: EstadoGuia[];
}

export interface FornecedorProximoGuia {
  nome: string;
  cidade: string;
  estado: string;
  telefone: string | null;
  whatsapp: string | null;
  destaque?: boolean;
  distanciaKm: number;
  mesmaCidade: boolean;
  // Campos enriquecidos pelo questionário de parceiros:
  logoUrl?: string | null;
  abrangenciaAtendimento?: AbrangenciaAtendimento;
  modalidadeAtendimento?: ModalidadeAtendimento | null;
  atendeCidadesVizinhas?: boolean;
  raioAtendimentoKm?: number | null;
  cidadesAtendidas?: string | null;
  produtos?: string[];
  outrosProdutos?: string[];
  telefoneContato?: string | null;
  whatsappContato?: string | null;
  instagram?: string | null;
  site?: string | null;
  descricao?: string | null;
}

export interface ResultadoBuscaCepGuia {
  cliente: {
    cep: string;
    cidade: string;
    uf: string;
    lat: number;
    lng: number;
  };
  raioMaximoKm: number;
  houveNoRaio: boolean;
  totalNoRaio: number;
  houveCorrespondencia: boolean;
  totalCorrespondencias: number;
  fornecedores: FornecedorProximoGuia[];
}

/**
 * Monta o texto de mensagem do WhatsApp incluindo a cidade/estado do cliente,
 * para o fornecedor já saber de onde o contato está vindo ao abrir a conversa.
 */
export function gerarMensagemWhatsAppComCidade(mensagemBase: string, cidade?: string, uf?: string): string {
  if (!cidade) return mensagemBase;
  const localizacao = uf ? `${cidade}/${uf}` : cidade;
  if (mensagemBase.includes("{{cidade}}")) {
    return mensagemBase.replaceAll("{{cidade}}", localizacao);
  }
  if (mensagemBase.includes("Preciso de um orçamento")) {
    return mensagemBase.replace("Preciso de um orçamento", `Sou de ${localizacao} e preciso de um orçamento`);
  }
  return `${mensagemBase} (Sou de ${localizacao})`;
}

export function parseJsonArraySafe(jsonStr: string | null | undefined): string[] {
  if (!jsonStr) return [];
  try {
    const parsed = JSON.parse(jsonStr);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

type QuestionarioPerfilPublico = Partial<Pick<
  typeof guiaFornecedoresQuestionarios.$inferSelect,
  | "logoUrl"
  | "atendeCidadesVizinhas"
  | "raioAtendimentoKm"
  | "cidadesAtendidas"
  | "produtos"
  | "outrosProdutos"
  | "telefoneContato"
  | "whatsapp"
  | "instagram"
  | "site"
  | "descricao"
>>;

type SupplierWhatsappContact = {
  whatsapp?: string | null;
  telefoneContato?: string | null;
};

function getSupplierWhatsappPhone(
  historicalPhone: string | null,
  contact?: SupplierWhatsappContact | null,
): string | null {
  return contact?.whatsapp?.trim() || contact?.telefoneContato?.trim() || historicalPhone;
}

/** Projeta para a ficha pública todos os dados que o parceiro preenche no questionário. */
export function dadosPerfilFornecedorPublico(
  questionario: QuestionarioPerfilPublico | null | undefined,
  telefoneHistorico: string | null,
  mensagemWhatsapp: string,
) {
  const telefoneWhatsapp = getSupplierWhatsappPhone(telefoneHistorico, questionario);
  const linkWhatsapp = telefoneWhatsapp ? formatarLinkWhatsApp(telefoneWhatsapp) : "";

  return {
    logoUrl: questionario?.logoUrl ?? null,
    abrangenciaAtendimento: obterAbrangenciaAtendimento(questionario),
    modalidadeAtendimento: obterModalidadeAtendimento(questionario),
    atendeCidadesVizinhas: questionario?.atendeCidadesVizinhas ?? false,
    raioAtendimentoKm: questionario?.raioAtendimentoKm ?? null,
    cidadesAtendidas: textoCidadesAtendidas(questionario),
    produtos: parseJsonArraySafe(questionario?.produtos),
    outrosProdutos: parseJsonArraySafe(questionario?.outrosProdutos),
    telefoneContato: questionario?.telefoneContato ?? null,
    whatsappContato: questionario?.whatsapp ?? null,
    instagram: questionario?.instagram ?? null,
    site: questionario?.site ?? null,
    descricao: questionario?.descricao ?? null,
    whatsapp: linkWhatsapp
      ? `${linkWhatsapp}?text=${encodeURIComponent(mensagemWhatsapp)}`
      : null,
  };
}

/**
 * Calcula fornecedores ordenados pela distância geodésica até o cliente (CEP).
 * Regras:
 *  - 1º: fornecedores dentro do raio de 300 km, ordenados do mais próximo ao mais distante.
 *  - Fallback quando não há ninguém em 300 km: indica os DOIS contatos mais próximos de todo o guia.
 *  - Mensagem do WhatsApp inclui a cidade/UF do cliente.
 */
export function calcularFornecedoresPorProximidade(
  fornecedores: FornecedorCalculado[],
  cliente: { cidade: string; uf: string; lat: number; lng: number },
  mensagemWhatsapp: string,
  raioKm = 300,
  questionariosMap: Map<string, any> = new Map(),
  coordenadasMunicipios?: MapaCoordenadasMunicipios,
): { fornecedores: FornecedorProximoGuia[]; houveNoRaio: boolean; totalNoRaio: number; houveCorrespondencia: boolean; totalCorrespondencias: number } {
  const comLocal = fornecedores.filter(f => f.estado && f.cidade);

  // Determina quem tem destaque por cidade para manter a mesma coerência
  const porCidadeEstado = new Map<string, FornecedorCalculado[]>();
  for (const f of comLocal) {
    const k = `${f.estado.toUpperCase()}|${f.cidade.toLowerCase()}`;
    if (!porCidadeEstado.has(k)) porCidadeEstado.set(k, []);
    porCidadeEstado.get(k)!.push(f);
  }

  const destaquesSet = new Set<string>();
  for (const [_, lista] of porCidadeEstado) {
    if (lista.length >= 2) {
      const ordenados = ordenarComDestaque(
        lista.map(f => ({
          nome: f.nome,
          cidade: f.cidade,
          telefone: f.telefone,
          whatsapp: null,
          pedidosJanela: f.pedidosJanela,
          destaqueForcado: f.destaqueForcado,
        }))
      );
      const v = ordenados.find(o => o.destaque);
      if (v) destaquesSet.add(`${v.nome}|${v.cidade}`);
    }
  }

  const msgPersonalizada = gerarMensagemWhatsAppComCidade(mensagemWhatsapp, cliente.cidade, cliente.uf);

  const listaComDistancia: Array<FornecedorProximoGuia & { pedidosJanela: number; destaqueForcado: boolean }> = [];
  const cidadeClienteNorm = cliente.cidade.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  const ufClienteNorm = cliente.uf.toUpperCase().trim();

  for (const f of comLocal) {
    const coords = coordenadasMunicipios?.get(normalizarChaveMunicipio(f.cidade, f.estado))
      ?? obterCoordenadasMunicipio(f.cidade, f.estado);
    if (!coords) continue;

    const distanciaKm = calcularDistanciaHaversineKm(cliente.lat, cliente.lng, coords.lat, coords.lng);
    const fCidadeNorm = f.cidade.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
    const mesmaCidade = fCidadeNorm === cidadeClienteNorm && f.estado.toUpperCase().trim() === ufClienteNorm;

    const ehDestaque = f.destaqueForcado || destaquesSet.has(`${f.nome}|${f.cidade}`);
    const q = questionariosMap.get(f.chave);
    const perfilPublico = dadosPerfilFornecedorPublico(q, f.telefone, msgPersonalizada);

    listaComDistancia.push({
      nome: f.nome,
      cidade: f.cidade,
      estado: f.estado.toUpperCase(),
      telefone: f.telefone,
      ...perfilPublico,
      destaque: ehDestaque ? true : undefined,
      distanciaKm,
      mesmaCidade,
      pedidosJanela: f.pedidosJanela,
      destaqueForcado: f.destaqueForcado,
    });
  }

  // Ordena por distância crescente; desempate por destaque, pedidos e nome
  listaComDistancia.sort((a, b) => {
    if (a.distanciaKm !== b.distanciaKm) return a.distanciaKm - b.distanciaKm;
    if (a.destaque && !b.destaque) return -1;
    if (!a.destaque && b.destaque) return 1;
    if (b.pedidosJanela !== a.pedidosJanela) return b.pedidosJanela - a.pedidosJanela;
    return a.nome.localeCompare(b.nome, "pt-BR");
  });

  const semInternos = (f: typeof listaComDistancia[number]): FornecedorProximoGuia => {
    const { pedidosJanela, destaqueForcado, ...pub } = f;
    return pub;
  };

  const correspondencias = listaComDistancia.filter((f) => {
    const abrangencia = f.abrangenciaAtendimento ?? "cidade";
    if (abrangencia === "brasil") return true;
    if (abrangencia === "estado") return f.estado === ufClienteNorm;
    if (abrangencia === "raio") {
      return f.distanciaKm <= Math.min(raioKm, f.raioAtendimentoKm ?? 300);
    }
    return f.mesmaCidade;
  });

  const prioridade = (f: typeof listaComDistancia[number]) => {
    if (f.abrangenciaAtendimento === "brasil") return 3;
    if (f.mesmaCidade) return 0;
    if (f.abrangenciaAtendimento === "raio") return 1;
    if (f.abrangenciaAtendimento === "estado") return 2;
    return 4;
  };
  correspondencias.sort((a, b) => {
    const ordem = prioridade(a) - prioridade(b);
    if (ordem !== 0) return ordem;
    if (a.distanciaKm !== b.distanciaKm) return a.distanciaKm - b.distanciaKm;
    if (a.destaque && !b.destaque) return -1;
    if (!a.destaque && b.destaque) return 1;
    if (b.pedidosJanela !== a.pedidosJanela) return b.pedidosJanela - a.pedidosJanela;
    return a.nome.localeCompare(b.nome, "pt-BR");
  });

  const dentroDoRaio = correspondencias.filter(f =>
    f.abrangenciaAtendimento !== "brasil" && f.distanciaKm <= raioKm
  );

  if (correspondencias.length > 0) {
    return {
      houveNoRaio: dentroDoRaio.length > 0,
      totalNoRaio: dentroDoRaio.length,
      houveCorrespondencia: true,
      totalCorrespondencias: correspondencias.length,
      fornecedores: correspondencias.map(semInternos),
    };
  }

  // Regra de fallback quando não tem ninguém em 300 km:
  // indica os DOIS contatos mais próximos, não importa a distância
  const doisMaisProximos = listaComDistancia.slice(0, 2);
  return {
    houveNoRaio: false,
    totalNoRaio: 0,
    houveCorrespondencia: false,
    totalCorrespondencias: 0,
    fornecedores: doisMaisProximos.map(semInternos),
  };
}

/** Ordena a lista inteira da cidade por nº de pedidos na janela (decrescente, desempate por
 * nome) — não é só o 1º lugar que segue esse critério, a lista toda reflete "quem tem mais
 * pedidos", nunca valor/faturamento. Só quando há 2+ fornecedores na cidade um deles ganha o
 * troféu de "mais procurada" (posição 1, `destaque: true`); com 1 só fornecedor o troféu não
 * diz nada (não tem com quem comparar). Prioridade de quem vence o troféu:
 *  1. Override manual (`destaqueForcado`) — usado quando o Daniel sabe que a contagem
 *     automática não reflete a realidade (ex.: nome do fornecedor gravado com grafias
 *     diferentes em O.S. diferentes, fragmentando a contagem), ou quando ele simplesmente
 *     decide que aquela empresa deve aparecer em 1º ali. Vale mesmo empatada ou atrás em
 *     pedidos — é uma decisão editorial, não estatística. Só um por cidade faz sentido; em
 *     caso de mais de um marcado (erro de cadastro), desempata por nome.
 *  2. Líder único (sem empate) por pedidos na janela, se ninguém tiver override. Empate no
 *     topo não marca ninguém (não dá para eleger "a mais procurada" sem dado que desempate),
 *     mas a lista continua ordenada por pedidos mesmo assim. */
export function ordenarComDestaque(lista: Array<FornecedorGuia & { pedidosJanela: number; destaqueForcado: boolean }>): FornecedorGuia[] {
  const nacionais = lista
    .filter(f => f.abrangenciaAtendimento === "brasil")
    .sort((a, b) => b.pedidosJanela - a.pedidosJanela || a.nome.localeCompare(b.nome, "pt-BR"));
  const porPedidos = lista
    .filter(f => f.abrangenciaAtendimento !== "brasil")
    .sort((a, b) => b.pedidosJanela - a.pedidosJanela || a.nome.localeCompare(b.nome, "pt-BR"));
  const semInternos = (f: (typeof porPedidos)[number]) => { const { pedidosJanela, destaqueForcado, ...pub } = f; return pub; };
  const semInternosNacional = (f: (typeof nacionais)[number]) => { const { pedidosJanela, destaqueForcado, ...pub } = f; return pub; };
  const forcados = porPedidos.filter(f => f.destaqueForcado);
  if (porPedidos.length < 2 && forcados.length === 0) {
    return [...porPedidos.map(semInternos), ...nacionais.map(semInternosNacional)];
  }
  const vencedor = forcados.length > 0
    ? [...forcados].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))[0]
    : (() => {
        const maxPedidos = porPedidos[0].pedidosJanela;
        const lideres = porPedidos.filter(f => f.pedidosJanela === maxPedidos);
        return maxPedidos > 0 && lideres.length === 1 ? lideres[0] : null;
      })();
  if (!vencedor) return [...porPedidos.map(semInternos), ...nacionais.map(semInternosNacional)];

  const resto = porPedidos.filter(f => f !== vencedor);
  return [
    { ...semInternos(vencedor), destaque: true },
    ...resto.map(semInternos),
    ...nacionais.map(semInternosNacional),
  ];
}

/** Agrupa por estado > cidade (unificando grafias com/sem acento da mesma cidade) e monta o
 * formato final da resposta, na mesma ordem/estrutura usada pelo guia. `mensagemWhatsapp` vai
 * já embutida no link (`?text=`), para o consumidor final não precisar digitar nada. */
export function agruparPorEstadoCidade(
  fornecedores: FornecedorCalculado[],
  mensagemWhatsapp: string,
  questionariosMap: Map<string, any> = new Map(),
  coordenadasMunicipios?: MapaCoordenadasMunicipios,
): GuiaFornecedoresResultado {
  const comLocal = fornecedores.filter(f => f.estado);

  // Unifica grafias de cidade dentro do mesmo estado (ex.: "Varzea Grande"/"Várzea Grande")
  const porEstadoCidade = new Map<string, Map<string, number>>();
  for (const f of comLocal) {
    const cidadeTitulo = f.cidade ? titleCase(f.cidade) : "(cidade não informada)";
    const k = `${f.estado}|${chaveSemAcento(cidadeTitulo)}`;
    if (!porEstadoCidade.has(k)) porEstadoCidade.set(k, new Map());
    const m = porEstadoCidade.get(k)!;
    m.set(cidadeTitulo, (m.get(cidadeTitulo) ?? 0) + 1);
  }
  const canonico = new Map<string, string>();
  for (const [k, grafias] of porEstadoCidade) {
    const qtdAcentos = (s: string) => (s.normalize("NFD").match(/[̀-ͯ]/g) ?? []).length;
    canonico.set(k, [...grafias.entries()].sort((a, b) => qtdAcentos(b[0]) - qtdAcentos(a[0]) || b[1] - a[1])[0][0]);
  }

  const porEstado = new Map<string, Map<string, Array<FornecedorGuia & { pedidosJanela: number; destaqueForcado: boolean }>>>();
  for (const f of comLocal) {
    const cidadeTitulo = f.cidade ? titleCase(f.cidade) : "(cidade não informada)";
    const cidadeFinal = canonico.get(`${f.estado}|${chaveSemAcento(cidadeTitulo)}`) ?? cidadeTitulo;
    if (!porEstado.has(f.estado)) porEstado.set(f.estado, new Map());
    const porCidade = porEstado.get(f.estado)!;
    if (!porCidade.has(cidadeFinal)) porCidade.set(cidadeFinal, []);
    const q = questionariosMap.get(f.chave);
    const perfilPublico = dadosPerfilFornecedorPublico(q, f.telefone, mensagemWhatsapp);
    porCidade.get(cidadeFinal)!.push({
      nome: f.nome, cidade: cidadeFinal, telefone: f.telefone,
      ...perfilPublico,
      cidadeBase: f.cidadeBase,
      estadoBase: f.estadoBase,
      atendeTodoMs: f.estado === "MS" && perfilPublico.abrangenciaAtendimento === "estado" ? true : undefined,
      pedidosJanela: f.pedidosJanela,
      destaqueForcado: f.destaqueForcado,
    });
  }

  const ufsOrdenadas = [...porEstado.keys()].sort((a, b) => (ESTADOS_NOME[a] ?? a).localeCompare(ESTADOS_NOME[b] ?? b, "pt-BR"));
  const estados: EstadoGuia[] = ufsOrdenadas.map(uf => {
    const porCidade = porEstado.get(uf)!;
    const cidades: CidadeGuia[] = [...porCidade.keys()].sort((a, b) => a.localeCompare(b, "pt-BR")).map(cidade => {
      const coords = coordenadasMunicipios?.get(normalizarChaveMunicipio(cidade, uf))
        ?? obterCoordenadasMunicipio(cidade, uf);
      return {
        cidade,
        lat: coords?.lat ?? null,
        lng: coords?.lng ?? null,
        fornecedores: ordenarComDestaque(porCidade.get(cidade)!),
      };
    });
    const totalParceiros = new Set(comLocal.filter(f => f.estado === uf).map(f => f.chave)).size;
    return { uf, nome: ESTADOS_NOME[uf] ?? uf, total: totalParceiros, cidades };
  });

  return {
    geradoEm: new Date().toISOString(),
    totalFornecedores: new Set(comLocal.map(f => f.chave)).size,
    estados,
  };
}

function expandirCoberturasDeclaradas(
  fornecedores: FornecedorCalculado[],
  questionariosMap: Map<string, any>,
): FornecedorCalculado[] {
  const destinos = new Map<string, { cidade: string; estado: string }>();
  for (const fornecedor of fornecedores) {
    if (!fornecedor.cidade || !fornecedor.estado) continue;
    destinos.set(
      `${fornecedor.estado.toUpperCase()}|${chaveSemAcento(fornecedor.cidade)}`,
      { cidade: fornecedor.cidade, estado: fornecedor.estado.toUpperCase() },
    );
  }

  return fornecedores.flatMap(f => {
    const questionario = questionariosMap.get(f.chave);
    const abrangencia = obterAbrangenciaAtendimento(questionario);
    if (abrangencia !== "estado" && abrangencia !== "brasil") return [f];

    const cidadesDestino = [...destinos.values()].filter(destino =>
      abrangencia === "brasil" || destino.estado === f.estado.toUpperCase()
    );
    if (cidadesDestino.length === 0) return [f];

    return cidadesDestino.map(destino => ({
      ...f,
      cidade: destino.cidade,
      estado: destino.estado,
      cidadeBase: f.cidade,
      estadoBase: f.estado,
    }));
  });
}

type MapaCoordenadasMunicipios = Map<string, { lat: number; lng: number }>;
let cacheMapaMunicipios: { expiresAt: number; value: MapaCoordenadasMunicipios } | null = null;
let carregamentoMapaMunicipios: Promise<MapaCoordenadasMunicipios> | null = null;

async function carregarMapaCoordenadasMunicipios(
  db: NonNullable<Awaited<ReturnType<typeof getDb>>>,
): Promise<MapaCoordenadasMunicipios> {
  if (cacheMapaMunicipios && cacheMapaMunicipios.expiresAt > Date.now()) return cacheMapaMunicipios.value;
  if (!carregamentoMapaMunicipios) {
    carregamentoMapaMunicipios = db.select({
      nome: municipiosBrasil.nome,
      uf: municipiosBrasil.uf,
      latitude: municipiosBrasil.latitude,
      longitude: municipiosBrasil.longitude,
    }).from(municipiosBrasil).then((rows) => {
      const mapa = new Map(rows.map(row => [
        normalizarChaveMunicipio(row.nome, row.uf),
        { lat: Number(row.latitude), lng: Number(row.longitude) },
      ]));
      cacheMapaMunicipios = { value: mapa, expiresAt: Date.now() + 30 * 60 * 1000 };
      return mapa;
    }).catch((error) => {
      carregamentoMapaMunicipios = null;
      throw error;
    });
  }
  const mapa = await carregamentoMapaMunicipios;
  carregamentoMapaMunicipios = null;
  return mapa;
}

async function obterMensagemWhatsapp(db: NonNullable<Awaited<ReturnType<typeof getDb>>>): Promise<string> {
  const [linha] = await db.select().from(guiaFornecedoresConfig).where(eq(guiaFornecedoresConfig.id, 1)).limit(1);
  return linha?.mensagemWhatsapp || MENSAGEM_WHATSAPP_PADRAO;
}

async function carregarQuestionariosMap(db: NonNullable<Awaited<ReturnType<typeof getDb>>>): Promise<Map<string, typeof guiaFornecedoresQuestionarios.$inferSelect>> {
  try {
    const rows = await db.select().from(guiaFornecedoresQuestionarios);
    return new Map(rows.map(r => [r.empresaChave, r]));
  } catch (e) {
    console.error("[guiaFornecedores] erro ao carregar questionarios:", e);
    return new Map();
  }
}

/** Lê historico_os + overrides e calcula os fornecedores (regra completa, ver
 * `calcularFornecedoresAtivos`) — usado por `montarGuia` e por qualquer lugar que precise da
 * cidade/estado/telefone atual de um fornecedor específico (ex.: gravar o clique, relatório mensal). */
async function carregarFornecedoresCalculados(db: NonNullable<Awaited<ReturnType<typeof getDb>>>): Promise<FornecedorCalculado[]> {
  const [linhas, overridesRows] = await Promise.all([
    db.select({
      empresa: historicoOs.empresa, cidade: historicoOs.cidade, estado: historicoOs.estado,
      telefone: historicoOs.telefone, tipoOs: historicoOs.tipoOs, status: historicoOs.status,
      mes: historicoOs.mes, ano: historicoOs.ano,
    }).from(historicoOs),
    db.select().from(guiaFornecedoresOverrides),
  ]);
  const primario = calcularFornecedoresAtivos(linhas, overridesRows);
  const fallback = calcularFornecedoresFallbackEstadosVazios(linhas, overridesRows, primario);
  return [...primario, ...fallback];
}

type CadastroClienteMubisys = {
  nomeFantasia: string | null;
  razaoSocial: string | null;
  cnpjCpf: string | null;
  telefone: string | null;
  email: string | null;
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cep: string | null;
  cidade: string | null;
  estado: string | null;
};

function indexarCadastroMubisys(clientes: CadastroClienteMubisys[]) {
  const porNome = new Map<string, CadastroClienteMubisys>();
  const telefonePorNome = new Map<string, string>();
  for (const cliente of clientes) {
    for (const nome of [cliente.nomeFantasia, cliente.razaoSocial]) {
      const chave = normalizeEmpresaKey(nome ?? "");
      if (!chave) continue;
      if (!porNome.has(chave)) porNome.set(chave, cliente);
      if (cliente.telefone && !telefonePorNome.has(chave)) telefonePorNome.set(chave, cliente.telefone);
    }
  }
  return { porNome, telefonePorNome };
}

function formatarEnderecoMubisys(cliente: CadastroClienteMubisys | null | undefined): string | null {
  if (!cliente) return null;
  const linha = [cliente.logradouro, cliente.numero].filter(Boolean).join(", ");
  const local = [cliente.bairro, cliente.cep ? `CEP ${cliente.cep}` : null].filter(Boolean).join(" · ");
  const cidadeEstado = [cliente.cidade, cliente.estado].filter(Boolean).join("/");
  const endereco = [linha, cliente.complemento, local, cidadeEstado].filter(Boolean).join(", ");
  return endereco || null;
}

function instanteDataOs(dataAprovacao: string | null, mes: number, ano: number): number {
  const texto = dataAprovacao?.trim() ?? "";
  const iso = texto.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) return Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  const brasileira = texto.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})/);
  if (brasileira) return Date.UTC(Number(brasileira[3]), Number(brasileira[2]) - 1, Number(brasileira[1]));
  return Date.UTC(ano, mes - 1, 1);
}

function obterUltimoVendedorPorCliente(linhas: Array<{
  id: number;
  empresa: string | null;
  vendedor: string | null;
  dataAprovacao: string | null;
  mes: number;
  ano: number;
  tipoOs: string | null;
  status: string | null;
}>): Map<string, string> {
  const ultimos = new Map<string, { vendedor: string; instante: number; id: number }>();
  for (const linha of linhas) {
    const vendedor = linha.vendedor?.trim();
    const empresa = linha.empresa?.trim();
    if (!vendedor || !empresa || !isOsNormalDb(linha)) continue;
    const chave = normalizeEmpresaKey(empresa);
    const instante = instanteDataOs(linha.dataAprovacao, linha.mes, linha.ano);
    const atual = ultimos.get(chave);
    if (!atual || instante > atual.instante || (instante === atual.instante && linha.id > atual.id)) {
      ultimos.set(chave, { vendedor, instante, id: linha.id });
    }
  }
  return new Map([...ultimos].map(([chave, valor]) => [chave, valor.vendedor]));
}

async function montarGuia(): Promise<GuiaFornecedoresResultado> {
  const db = await getDb();
  if (!db) return { geradoEm: new Date().toISOString(), totalFornecedores: 0, estados: [] };

  const [fornecedores, mensagemWhatsapp, qMap, coordenadasMunicipios] = await Promise.all([
    carregarFornecedoresCalculados(db),
    obterMensagemWhatsapp(db),
    carregarQuestionariosMap(db),
    carregarMapaCoordenadasMunicipios(db),
  ]);
  return agruparPorEstadoCidade(expandirCoberturasDeclaradas(fornecedores, qMap), mensagemWhatsapp, qMap, coordenadasMunicipios);
}

export const guiaFornecedoresRouter = router({
  /** Lista pública para o site espelho, incluindo dados que o parceiro preenche no perfil.
   * Métricas comerciais, contagens de compras e cliques internos nunca são expostas. */
  listarPublico: publicProcedure.query(() => montarGuia()),

  /** Busca fornecedores por CEP e raio de proximidade (padrão 300 km).
   * Se não houver nenhum em 300 km, retorna os 2 mais próximos de todo o guia.
   * Já injeta a cidade/UF do cliente no texto da mensagem do WhatsApp. */
  buscarPorCep: publicProcedure
    .input(z.object({
      cep: z.string().trim().min(8).max(10),
      raioKm: z.number().int().min(10).max(2000).default(300),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Banco de dados indisponível no momento.",
        });
      }

      const coordenadasMunicipios = await carregarMapaCoordenadasMunicipios(db);
      const dadosCep = await consultarDadosCep(input.cep, (cidade, uf) =>
        coordenadasMunicipios.get(normalizarChaveMunicipio(cidade, uf))
          ?? obterCoordenadasMunicipio(cidade, uf)
      );
      if (!dadosCep) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Não foi possível localizar o CEP informado. Verifique os números digitados.",
        });
      }
      const [fornecedores, mensagemWhatsapp, qMap] = await Promise.all([
        carregarFornecedoresCalculados(db),
        obterMensagemWhatsapp(db),
        carregarQuestionariosMap(db),
      ]);

      const resultado = calcularFornecedoresPorProximidade(
        fornecedores,
        {
          cidade: dadosCep.cidade,
          uf: dadosCep.uf,
          lat: dadosCep.lat,
          lng: dadosCep.lng,
        },
        mensagemWhatsapp,
        input.raioKm,
        qMap,
        coordenadasMunicipios,
      );

      return {
        cliente: dadosCep,
        raioMaximoKm: input.raioKm,
        houveNoRaio: resultado.houveNoRaio,
        totalNoRaio: resultado.totalNoRaio,
        houveCorrespondencia: resultado.houveCorrespondencia,
        totalCorrespondencias: resultado.totalCorrespondencias,
        fornecedores: resultado.fornecedores,
      };
    }),

  /** Uma linha por carregamento de página; front-end manda um id anônimo gerado no navegador
   * (localStorage), nunca IP ou dado que identifique a pessoa. */
  registrarVisita: publicProcedure
    .input(z.object({ visitanteId: z.string().trim().min(8).max(64) }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) return { ok: false };
      await db.insert(guiaFornecedoresVisitas).values({ visitanteId: input.visitanteId });
      return { ok: true };
    }),

  /** Conta 1 clique no botão de WhatsApp de um fornecedor (upsert por nome normalizado) e grava
   * um evento individual (com a cidade/estado atuais do fornecedor) para dar para filtrar por
   * período e montar o ranking por estado depois. */
  registrarClique: publicProcedure
    .input(z.object({ empresa: z.string().trim().min(1) }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) return { ok: false };
      const chave = normalizeEmpresaKey(input.empresa);
      const agora = new Date();
      const fornecedores = await carregarFornecedoresCalculados(db);
      const achado = fornecedores.find(f => f.chave === chave);
      await Promise.all([
        db.insert(guiaFornecedoresCliques)
          .values({ empresaChave: chave, empresaNome: input.empresa, cliques: 1, ultimoCliqueEm: agora })
          .onConflictDoUpdate({
            target: guiaFornecedoresCliques.empresaChave,
            set: { cliques: sql`${guiaFornecedoresCliques.cliques} + 1`, ultimoCliqueEm: agora, empresaNome: input.empresa, updatedAt: agora },
          }),
        db.insert(guiaFornecedoresCliqueEventos).values({
          empresaChave: chave, empresaNome: input.empresa,
          cidade: achado?.cidade || null, estado: achado?.estado || null,
          createdAt: agora,
        }),
      ]);
      return { ok: true };
    }),

  // ─── Aba interna (protegida) ────────────────────────────────────────────────

  /** Estatísticas para o painel interno: visitas totais/únicas (30 dias) e cliques por
   * fornecedor. Também devolve `naoQualificados` — fornecedores que têm clique registrado mas
   * já saíram da lista automática, útil para o Daniel decidir se cria um "incluir" manual. */
  getEstatisticas: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) return { visitasTotais: 0, visitantesUnicos: 0, cliques: [] as Array<{
      empresaChave: string; empresaNome: string; cliques: number; ultimoCliqueEm: Date | null; ativoNoGuia: boolean;
      whatsappPhone: string | null; whatsappUrl: string | null; whatsappReviewed: boolean;
      whatsappReviewedAt: Date | null; whatsappReviewDetail: string | null;
    }> };

    const desde30d = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const [{ total, unicos }] = await db.select({
      total: sql<number>`count(*)::int`,
      unicos: sql<number>`count(distinct ${guiaFornecedoresVisitas.visitanteId})::int`,
    }).from(guiaFornecedoresVisitas).where(sql`${guiaFornecedoresVisitas.createdAt} >= ${desde30d}`);

    const [cliquesRows, guiaAtual, questionarios, overrides, revisoesManuais] = await Promise.all([
      db.select().from(guiaFornecedoresCliques).orderBy(desc(guiaFornecedoresCliques.cliques)),
      montarGuia(),
      carregarQuestionariosMap(db),
      db.select({ empresaChave: guiaFornecedoresOverrides.empresaChave, telefone: guiaFornecedoresOverrides.telefone })
        .from(guiaFornecedoresOverrides),
      db.select({
        empresaChave: guiaFornecedoresRelatorioStatus.empresaChave,
        telefoneValidado: guiaFornecedoresRelatorioStatus.telefoneValidado,
        whatsappVerificadoEm: guiaFornecedoresRelatorioStatus.whatsappVerificadoEm,
        whatsappDetalhe: guiaFornecedoresRelatorioStatus.whatsappDetalhe,
      }).from(guiaFornecedoresRelatorioStatus)
        .where(eq(guiaFornecedoresRelatorioStatus.whatsappFonte, "manual"))
        .orderBy(desc(guiaFornecedoresRelatorioStatus.whatsappVerificadoEm)),
    ]);
    const chavesNoGuia = new Set(guiaAtual.estados.flatMap(e => e.cidades.flatMap(c => c.fornecedores.map(f => normalizeEmpresaKey(f.nome)))));
    const telefonePorChave = new Map<string, string>();
    for (const estado of guiaAtual.estados) {
      for (const cidade of estado.cidades) {
        for (const fornecedor of cidade.fornecedores) {
          const telefone = getSupplierWhatsappPhone(fornecedor.telefone, {
            whatsapp: fornecedor.whatsappContato,
            telefoneContato: fornecedor.telefoneContato,
          });
          if (telefone) telefonePorChave.set(normalizeEmpresaKey(fornecedor.nome), telefone);
        }
      }
    }
    for (const [chave, questionario] of questionarios) {
      const telefone = getSupplierWhatsappPhone(null, questionario);
      if (telefone && !telefonePorChave.has(chave)) telefonePorChave.set(chave, telefone);
    }
    for (const override of overrides) {
      if (override.telefone && !telefonePorChave.has(override.empresaChave)) {
        telefonePorChave.set(override.empresaChave, override.telefone);
      }
    }
    const revisaoManualPorChave = new Map<string, (typeof revisoesManuais)[number]>();
    for (const revisao of revisoesManuais) {
      if (!revisaoManualPorChave.has(revisao.empresaChave)) {
        revisaoManualPorChave.set(revisao.empresaChave, revisao);
      }
    }

    return {
      visitasTotais: total, visitantesUnicos: unicos,
      cliques: cliquesRows.map(c => {
        const whatsappPhone = telefonePorChave.get(c.empresaChave) ?? null;
        const numero = whatsappPhone ? normalizarTelefone(whatsappPhone) : null;
        const revisao = revisaoManualPorChave.get(c.empresaChave);
        const whatsappReviewed = !!numero && revisao?.telefoneValidado === numero;
        return {
          empresaChave: c.empresaChave,
          empresaNome: c.empresaNome,
          cliques: c.cliques,
          ultimoCliqueEm: c.ultimoCliqueEm,
          ativoNoGuia: chavesNoGuia.has(c.empresaChave),
          whatsappPhone,
          whatsappUrl: numero ? `https://wa.me/${numero}` : null,
          whatsappReviewed,
          whatsappReviewedAt: whatsappReviewed ? revisao?.whatsappVerificadoEm ?? null : null,
          whatsappReviewDetail: whatsappReviewed ? revisao?.whatsappDetalhe ?? null : null,
        };
      }),
    };
  }),

  /** Registra a conferência manual do número exibido. A conferência pertence ao telefone atual;
   * quando o cadastro muda, o número deixa de corresponder e volta a aparecer como pendente. */
  markWhatsappReviewed: protectedProcedure
    .input(z.object({
      supplierKey: z.string().trim().min(1).max(256),
      phone: z.string().trim().min(1).max(40),
      month: z.number().int().min(1).max(12),
      year: z.number().int().min(2020).max(2100),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB indisponível." });

      const [clique] = await db.select({ empresaChave: guiaFornecedoresCliques.empresaChave })
        .from(guiaFornecedoresCliques)
        .where(eq(guiaFornecedoresCliques.empresaChave, input.supplierKey))
        .limit(1);
      if (!clique) throw new TRPCError({ code: "NOT_FOUND", message: "Fornecedor não encontrado no relatório." });

      const [fornecedores, questionarios, overrides] = await Promise.all([
        carregarFornecedoresCalculados(db),
        carregarQuestionariosMap(db),
        db.select({ empresaChave: guiaFornecedoresOverrides.empresaChave, telefone: guiaFornecedoresOverrides.telefone })
          .from(guiaFornecedoresOverrides)
          .where(eq(guiaFornecedoresOverrides.empresaChave, input.supplierKey))
          .limit(1),
      ]);
      const fornecedor = fornecedores.find(item => item.chave === input.supplierKey);
      const telefoneAtual = getSupplierWhatsappPhone(
        fornecedor?.telefone ?? overrides[0]?.telefone ?? null,
        questionarios.get(input.supplierKey),
      );
      const numeroAtual = telefoneAtual ? normalizarTelefone(telefoneAtual) : null;
      const numeroInformado = normalizarTelefone(input.phone);
      if (!numeroAtual || numeroAtual !== numeroInformado) {
        throw new TRPCError({ code: "CONFLICT", message: "O telefone do cadastro mudou. Atualize a lista antes de conferir." });
      }

      const agora = new Date();
      const usuario = ctx.user?.name?.trim() || ctx.user?.email || "usuário autenticado";
      const detalhe = `Conferido manualmente por ${usuario}.`.slice(0, 200);
      await db.insert(guiaFornecedoresRelatorioStatus).values({
        empresaChave: input.supplierKey,
        mes: input.month,
        ano: input.year,
        telefoneValidado: numeroAtual,
        whatsappTelefoneValido: true,
        whatsappTemConta: true,
        whatsappNumero: numeroAtual,
        whatsappFonte: "manual",
        whatsappDetalhe: detalhe,
        whatsappVerificadoEm: agora,
        updatedAt: agora,
      }).onConflictDoUpdate({
        target: [guiaFornecedoresRelatorioStatus.ano, guiaFornecedoresRelatorioStatus.mes, guiaFornecedoresRelatorioStatus.empresaChave],
        set: {
          telefoneValidado: numeroAtual,
          whatsappTelefoneValido: true,
          whatsappTemConta: true,
          whatsappNumero: numeroAtual,
          whatsappFonte: "manual",
          whatsappDetalhe: detalhe,
          whatsappVerificadoEm: agora,
          updatedAt: agora,
        },
      });
      return { ok: true, reviewedAt: agora };
    }),

  /** Config atual (mensagem do WhatsApp + template do relatório mensal). Sempre devolve algo,
   * mesmo sem linha salva ainda. */
  getConfig: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) return { mensagemWhatsapp: MENSAGEM_WHATSAPP_PADRAO, mensagemRelatorioMensal: MENSAGEM_RELATORIO_MENSAL_PADRAO, usuarioNome: null, updatedAt: null };
    const [linha] = await db.select().from(guiaFornecedoresConfig).where(eq(guiaFornecedoresConfig.id, 1)).limit(1);
    return {
      mensagemWhatsapp: linha?.mensagemWhatsapp || MENSAGEM_WHATSAPP_PADRAO,
      mensagemRelatorioMensal: linha?.mensagemRelatorioMensal || MENSAGEM_RELATORIO_MENSAL_PADRAO,
      usuarioNome: linha?.usuarioNome ?? null,
      updatedAt: linha?.updatedAt ?? null,
    };
  }),

  /** Salva um ou os dois textos — manda só o que mudou; o outro mantém o valor já salvo. */
  salvarConfig: protectedProcedure
    .input(z.object({
      mensagemWhatsapp: z.string().trim().min(1).max(1000).optional(),
      mensagemRelatorioMensal: z.string().trim().min(1).max(2000).optional(),
    }).refine(v => v.mensagemWhatsapp || v.mensagemRelatorioMensal, { message: "Nada para salvar." }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB indisponível");
      const [atual] = await db.select().from(guiaFornecedoresConfig).where(eq(guiaFornecedoresConfig.id, 1)).limit(1);
      const dados = {
        mensagemWhatsapp: input.mensagemWhatsapp ?? atual?.mensagemWhatsapp ?? MENSAGEM_WHATSAPP_PADRAO,
        mensagemRelatorioMensal: input.mensagemRelatorioMensal ?? atual?.mensagemRelatorioMensal ?? MENSAGEM_RELATORIO_MENSAL_PADRAO,
        usuarioNome: ctx.user?.name ?? "Desconhecido", updatedAt: new Date(),
      };
      await db.insert(guiaFornecedoresConfig)
        .values({ id: 1, ...dados })
        .onConflictDoUpdate({ target: guiaFornecedoresConfig.id, set: dados });
      return { ok: true };
    }),

  /** Estatísticas filtradas por período (o front-end manda o intervalo já calculado, seja um dia
   * ou um mês inteiro): visitas, cliques totais e rankings por fornecedor e por estado. Os
   * cliques anteriores a 26/09/2026 (migration 0044) não têm data real — foram espalhados entre o
   * primeiro e o último clique de cada fornecedor, então a divisão por dia deles é aproximada. */
  getEstatisticasPeriodo: protectedProcedure
    .input(z.object({
      inicio: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      fim: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return { visitasTotais: 0, visitantesUnicos: 0, cliquesTotais: 0, porFornecedor: [] as Array<{ empresaNome: string; cliques: number; ultimoCliqueEm: Date | null; ativoNoGuia: boolean }>, porEstado: [] as Array<{ uf: string; nome: string; cliques: number }> };

      const de = new Date(`${input.inicio}T00:00:00`);
      const ate = new Date(`${input.fim}T23:59:59.999`);

      const [[{ total, unicos }], eventos, fornecedores] = await Promise.all([
        db.select({
          total: sql<number>`count(*)::int`,
          unicos: sql<number>`count(distinct ${guiaFornecedoresVisitas.visitanteId})::int`,
        }).from(guiaFornecedoresVisitas)
          .where(and(gte(guiaFornecedoresVisitas.createdAt, de), lte(guiaFornecedoresVisitas.createdAt, ate))),
        db.select().from(guiaFornecedoresCliqueEventos)
          .where(and(gte(guiaFornecedoresCliqueEventos.createdAt, de), lte(guiaFornecedoresCliqueEventos.createdAt, ate))),
        carregarFornecedoresCalculados(db),
      ]);
      // Mesma condição do guia público: só aparece quem tem estado.
      const chavesNoGuia = new Set(fornecedores.filter(f => f.estado).map(f => f.chave));
      const estadoPorChave = new Map(fornecedores.map(f => [f.chave, f.estado]));

      const porFornecedorMap = new Map<string, { empresaNome: string; cliques: number; ultimoCliqueEm: Date | null }>();
      const porEstadoMap = new Map<string, number>();
      for (const ev of eventos) {
        const atual = porFornecedorMap.get(ev.empresaChave) ?? { empresaNome: ev.empresaNome, cliques: 0, ultimoCliqueEm: null as Date | null };
        atual.cliques++;
        if (!atual.ultimoCliqueEm || ev.createdAt > atual.ultimoCliqueEm) atual.ultimoCliqueEm = ev.createdAt;
        porFornecedorMap.set(ev.empresaChave, atual);
        // Eventos vindos do backfill dos cliques antigos não têm estado gravado.
        const uf = ev.estado || estadoPorChave.get(ev.empresaChave);
        if (uf) porEstadoMap.set(uf, (porEstadoMap.get(uf) ?? 0) + 1);
      }

      const porFornecedor = [...porFornecedorMap.entries()]
        .map(([chave, v]) => ({ ...v, ativoNoGuia: chavesNoGuia.has(chave) }))
        .sort((a, b) => b.cliques - a.cliques);
      const porEstado = [...porEstadoMap.entries()]
        .map(([uf, cliques]) => ({ uf, nome: ESTADOS_NOME[uf] ?? uf, cliques }))
        .sort((a, b) => b.cliques - a.cliques);

      return { visitasTotais: total, visitantesUnicos: unicos, cliquesTotais: eventos.length, porFornecedor, porEstado };
    }),

  /** Relatório mensal para copiar/mandar a cada fornecedor: quantas indicações (cliques) ele
   * recebeu no mês escolhido, com telefone/link de WhatsApp para mandar direto. */
  getRelatorioMensal: protectedProcedure
    .input(z.object({ mes: z.number().int().min(1).max(12), ano: z.number().int().min(2020).max(2100) }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return { itens: [] as Array<{
        empresaChave: string; empresaNome: string; cidade: string; estado: string;
        telefone: string | null; whatsappBase: string | null; quantidade: number; vendedor: string | null;
        mensagemEnviada: boolean; mensagemEnviadaEm: Date | null; mensagemEnviadaPor: string | null;
        whatsappTelefoneValido: boolean | null; whatsappTemConta: boolean | null; whatsappNumero: string | null;
        whatsappFonte: string | null; whatsappDetalhe: string | null; whatsappVerificadoEm: Date | null;
      }> };

      const inicio = new Date(input.ano, input.mes - 1, 1, 0, 0, 0);
      const fim = new Date(input.ano, input.mes, 0, 23, 59, 59, 999);

      const [eventos, fornecedores, historicoVendedores, controles] = await Promise.all([
        db.select().from(guiaFornecedoresCliqueEventos)
          .where(and(gte(guiaFornecedoresCliqueEventos.createdAt, inicio), lte(guiaFornecedoresCliqueEventos.createdAt, fim))),
        carregarFornecedoresCalculados(db),
        db.select({
          id: historicoOs.id, empresa: historicoOs.empresa, vendedor: historicoOs.vendedor,
          dataAprovacao: historicoOs.dataAprovacao, mes: historicoOs.mes, ano: historicoOs.ano,
          tipoOs: historicoOs.tipoOs, status: historicoOs.status,
        }).from(historicoOs),
        db.select().from(guiaFornecedoresRelatorioStatus).where(and(
          eq(guiaFornecedoresRelatorioStatus.mes, input.mes),
          eq(guiaFornecedoresRelatorioStatus.ano, input.ano),
        )),
      ]);

      const infoPorChave = new Map(fornecedores.map(f => [f.chave, f]));
      const ultimoVendedorPorChave = obterUltimoVendedorPorCliente(historicoVendedores);
      const controlePorChave = new Map(controles.map(controle => [controle.empresaChave, controle]));
      const qtdPorChave = new Map<string, { empresaNome: string; quantidade: number; cidade: string; estado: string }>();
      for (const ev of eventos) {
        const atual = qtdPorChave.get(ev.empresaChave) ?? { empresaNome: ev.empresaNome, quantidade: 0, cidade: ev.cidade || "", estado: ev.estado || "" };
        atual.quantidade++;
        qtdPorChave.set(ev.empresaChave, atual);
      }

      const itens = [...qtdPorChave.entries()].map(([chave, v]) => {
        const info = infoPorChave.get(chave);
        const telefone = info?.telefone ?? null;
        const controle = controlePorChave.get(chave);
        const telefoneCanonico = telefone ? normalizarTelefone(telefone) : null;
        const validacaoAtual = telefoneCanonico && controle?.telefoneValidado === telefoneCanonico ? controle : null;
        return {
          empresaChave: chave,
          empresaNome: info?.nome ?? v.empresaNome,
          cidade: info?.cidade || v.cidade,
          estado: info?.estado || v.estado,
          telefone,
          whatsappBase: telefone ? formatarLinkWhatsApp(telefone) : null,
          quantidade: v.quantidade,
          vendedor: ultimoVendedorPorChave.get(chave) ?? null,
          mensagemEnviada: controle?.mensagemEnviada ?? false,
          mensagemEnviadaEm: controle?.mensagemEnviadaEm ?? null,
          mensagemEnviadaPor: controle?.mensagemEnviadaPor ?? null,
          whatsappTelefoneValido: validacaoAtual?.whatsappTelefoneValido ?? null,
          whatsappTemConta: validacaoAtual?.whatsappTemConta ?? null,
          whatsappNumero: validacaoAtual?.whatsappNumero ?? null,
          whatsappFonte: validacaoAtual?.whatsappFonte ?? null,
          whatsappDetalhe: validacaoAtual?.whatsappDetalhe ?? null,
          whatsappVerificadoEm: validacaoAtual?.whatsappVerificadoEm ?? null,
        };
      }).sort((a, b) => b.quantidade - a.quantidade || a.empresaNome.localeCompare(b.empresaNome, "pt-BR"));

      return { itens };
    }),

  statusValidacaoWhatsapp: protectedProcedure.query(() => ({
    configurada: proxyboxWhatsappConfigurado(),
    alternativaCampanhas: true,
  })),

  validarNumerosWhatsapp: protectedProcedure
    .input(z.object({
      mes: z.number().int().min(1).max(12),
      ano: z.number().int().min(2020).max(2100),
      itens: z.array(z.object({
        empresaChave: z.string().trim().min(1).max(256),
        telefone: z.string().trim().min(1).max(40),
      })).min(1).max(100),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB indisponível." });
      const chaveTelefone = (telefone: string) => normalizarTelefone(telefone) ?? telefone.replace(/\D/g, "");
      const verificadoEm = new Date();
      let resultados: Array<{
        telefone: string;
        telefoneValido: boolean;
        temWhatsapp: boolean | null;
        numeroWhatsapp: string | null;
        fonte: "proxybox" | "historico_campanhas";
        detalhe: string;
        verificadoEm: string;
      }>;
      let aviso: string | null = null;

      if (proxyboxWhatsappConfigurado()) {
        try {
          const consulta = await consultarNumerosWhatsapp(input.itens.map(item => item.telefone));
          resultados = consulta.resultados.map(item => ({
            ...item,
            fonte: "proxybox",
            detalhe: item.temWhatsapp === true ? "Número registrado no WhatsApp." : item.temWhatsapp === false ? "Número não registrado no WhatsApp." : "Consulta sem confirmação.",
            verificadoEm: consulta.verificadoEm,
          }));
        } catch (error) {
          aviso = error instanceof Error ? error.message : "A API ProxyBox não respondeu; usando o histórico de Campanhas.";
          resultados = [];
        }
      } else {
        aviso = "ProxyBox sem chave; usando somente o histórico de entregas das Campanhas.";
        resultados = [];
      }

      if (resultados.length === 0) {
        const telefonesValidos = [...new Set(input.itens
          .map(item => normalizarTelefone(item.telefone))
          .filter((telefone): telefone is string => !!telefone))];
        const linhasHistorico = telefonesValidos.length === 0 ? [] : await db.select({
          telefone: campanhasWhatsappDisparoItens.telefone,
          status: campanhasWhatsappDisparoItens.status,
          detalhe: campanhasWhatsappDisparoItens.statusDetalhe,
          consultadoEm: campanhasWhatsappDisparoItens.statusConsultadoEm,
          criadoEm: campanhasWhatsappDisparoItens.createdAt,
        }).from(campanhasWhatsappDisparoItens)
          .where(inArray(campanhasWhatsappDisparoItens.telefone, telefonesValidos));

        const evidenciaPorTelefone = new Map<string, { temWhatsapp: boolean; detalhe: string; instante: number }>();
        for (const linha of linhasHistorico) {
          const telefone = normalizarTelefone(linha.telefone);
          const status = linha.status?.trim().toUpperCase() ?? "";
          const detalheCru = linha.detalhe ?? "";
          const entregue = ["DELIVERED", "READ", "ENTREGUE", "LIDO"].includes(status);
          const naoRegistrado = ["FAILED", "ERROR", "REJECTED", "FALHOU", "ERRO", "REJEITADO"].includes(status)
            && /(not registered on whatsapp|not on whatsapp|not a whatsapp user|does not have whatsapp|número não registrado no whatsapp|numero nao registrado no whatsapp)/i.test(detalheCru);
          if (!telefone || (!entregue && !naoRegistrado)) continue;
          const instante = (linha.consultadoEm ?? linha.criadoEm).getTime();
          const atual = evidenciaPorTelefone.get(telefone);
          if (!atual || instante > atual.instante) {
            evidenciaPorTelefone.set(telefone, {
              temWhatsapp: entregue,
              detalhe: entregue ? (status === "READ" || status === "LIDO" ? "Mensagem lida em uma Campanha." : "Mensagem entregue em uma Campanha.") : "A WTS.Chat informou que o número não está registrado no WhatsApp.",
              instante,
            });
          }
        }

        resultados = input.itens.map(item => {
          const telefone = chaveTelefone(item.telefone);
          const telefoneValido = !!normalizarTelefone(item.telefone);
          const evidencia = telefoneValido ? evidenciaPorTelefone.get(telefone) : undefined;
          return {
            telefone,
            telefoneValido,
            temWhatsapp: evidencia?.temWhatsapp ?? null,
            numeroWhatsapp: null,
            fonte: "historico_campanhas" as const,
            detalhe: !telefoneValido ? "Formato de telefone inválido." : evidencia?.detalhe ?? "Sem entrega ou leitura anterior para confirmar este número.",
            verificadoEm: evidencia ? new Date(evidencia.instante).toISOString() : verificadoEm.toISOString(),
          };
        });
      }

      const resultadoPorTelefone = new Map(resultados.map(item => [item.telefone, item]));
      const atualizacoes = input.itens.map(item => {
        const telefone = chaveTelefone(item.telefone);
        const resultado = resultadoPorTelefone.get(telefone);
        if (!resultado) throw new TRPCError({ code: "BAD_GATEWAY", message: "A validação não retornou todos os números." });
        return {
          empresaChave: item.empresaChave,
          mes: input.mes,
          ano: input.ano,
          telefoneValidado: telefone,
          whatsappTelefoneValido: resultado.telefoneValido,
          whatsappTemConta: resultado.temWhatsapp,
          whatsappNumero: resultado.numeroWhatsapp,
          whatsappFonte: resultado.fonte,
          whatsappDetalhe: resultado.detalhe.slice(0, 200),
          whatsappVerificadoEm: new Date(resultado.verificadoEm),
          updatedAt: new Date(),
        };
      });
      await db.insert(guiaFornecedoresRelatorioStatus).values(atualizacoes).onConflictDoUpdate({
        target: [guiaFornecedoresRelatorioStatus.ano, guiaFornecedoresRelatorioStatus.mes, guiaFornecedoresRelatorioStatus.empresaChave],
        set: {
          telefoneValidado: sql`excluded.telefone_validado`,
          whatsappTelefoneValido: sql`excluded.whatsapp_telefone_valido`,
          whatsappTemConta: sql`excluded.whatsapp_tem_conta`,
          whatsappNumero: sql`excluded.whatsapp_numero`,
          whatsappFonte: sql`excluded.whatsapp_fonte`,
          whatsappDetalhe: sql`excluded.whatsapp_detalhe`,
          whatsappVerificadoEm: sql`excluded.whatsapp_verificado_em`,
          updatedAt: sql`excluded.updated_at`,
        },
      });

      return {
        resultados,
        aviso,
        confirmados: resultados.filter(item => item.temWhatsapp === true).length,
        semWhatsapp: resultados.filter(item => item.temWhatsapp === false).length,
        semEvidencia: resultados.filter(item => item.temWhatsapp === null && item.telefoneValido).length,
        invalidos: resultados.filter(item => !item.telefoneValido).length,
      };
    }),

  atualizarStatusMensagemRelatorio: protectedProcedure
    .input(z.object({
      mes: z.number().int().min(1).max(12),
      ano: z.number().int().min(2020).max(2100),
      empresaChave: z.string().trim().min(1).max(256),
      mensagemEnviada: z.boolean(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB indisponível." });
      const enviadoEm = input.mensagemEnviada ? new Date() : null;
      const enviadoPor = input.mensagemEnviada ? (ctx.user?.name || ctx.user?.email || "Desconhecido") : null;
      await db.insert(guiaFornecedoresRelatorioStatus).values({
        mes: input.mes,
        ano: input.ano,
        empresaChave: input.empresaChave,
        mensagemEnviada: input.mensagemEnviada,
        mensagemEnviadaEm: enviadoEm,
        mensagemEnviadaPor: enviadoPor,
        updatedAt: new Date(),
      }).onConflictDoUpdate({
        target: [guiaFornecedoresRelatorioStatus.ano, guiaFornecedoresRelatorioStatus.mes, guiaFornecedoresRelatorioStatus.empresaChave],
        set: {
          mensagemEnviada: input.mensagemEnviada,
          mensagemEnviadaEm: enviadoEm,
          mensagemEnviadaPor: enviadoPor,
          updatedAt: new Date(),
        },
      });
      return { ok: true };
    }),

  /** Situação do telefone em historico_os, mês a mês (24 meses, ver MESES_BACKFILL_PADRAO), com
   * as janelas de 7 dias que o botão "Completar telefones" percorre. */
  planoTelefones: protectedProcedure.query(() => planoBackfillTelefone()),

  /** Busca no MubiSys os telefones de UMA janela de até 7 dias e grava onde ainda está vazio.
   * O navegador chama uma janela por vez (cada uma leva alguns segundos). */
  completarTelefonesJanela: protectedProcedure
    .input(z.object({ di: z.string(), df: z.string() }))
    .mutation(async ({ input }) => {
      if (!janelaValida(input)) throw new TRPCError({ code: "BAD_REQUEST", message: "Janela de datas inválida." });
      return completarTelefonesJanela(input);
    }),

  listarOverrides: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) return [];
    return db.select().from(guiaFornecedoresOverrides).orderBy(desc(guiaFornecedoresOverrides.updatedAt));
  }),

  /** Cria/atualiza um ajuste manual. `acao: "incluir"` aceita telefone/cidade/estado (para um
   * fornecedor sem O.S. recente o suficiente para ter esses dados em historico_os).
   * `destaqueForcado` força o troféu de "mais procurada" na cidade dele, ignorando a contagem
   * automática de pedidos (ver `ordenarComDestaque`). */
  salvarOverride: protectedProcedure
    .input(z.object({
      empresa: z.string().trim().min(1).max(256),
      acao: z.enum(["incluir", "excluir"]),
      telefone: z.string().trim().max(32).optional(),
      cidade: z.string().trim().max(128).optional(),
      estado: z.string().trim().length(2).optional(),
      destaqueForcado: z.boolean().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB indisponível");
      const chave = normalizeEmpresaKey(input.empresa);
      const agora = new Date();
      const dados = {
        empresaNome: input.empresa, acao: input.acao,
        telefone: input.telefone || null, cidade: input.cidade || null, estado: input.estado?.toUpperCase() || null,
        destaqueForcado: input.destaqueForcado ?? false,
        usuarioId: ctx.user?.id ?? null, usuarioNome: ctx.user?.name ?? "Desconhecido", updatedAt: agora,
      };
      await db.insert(guiaFornecedoresOverrides)
        .values({ empresaChave: chave, ...dados })
        .onConflictDoUpdate({ target: guiaFornecedoresOverrides.empresaChave, set: dados });
      return { ok: true };
    }),

  removerOverride: protectedProcedure
    .input(z.object({ id: z.number().int() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB indisponível");
      await db.delete(guiaFornecedoresOverrides).where(eq(guiaFornecedoresOverrides.id, input.id));
      return { ok: true };
    }),

  // ─── Questionários de Fornecedores Parceiros ────────────────────────────────

  /** Atualiza o espelho de clientes do MubiSys e, ao concluir todas as páginas, troca os telefones
   * dos perfis e disponibiliza os dados cadastrais atuais na ficha interna de cada parceiro. */
  atualizarDadosCadastroMubisys: protectedProcedure
    .input(z.object({ pagina: z.number().int().min(1).default(1) }))
    .mutation(async ({ input }) => {
      let lote: Awaited<ReturnType<typeof sincronizarClientesLote>>;
      try {
        lote = await sincronizarClientesLote(input.pagina);
      } catch (erro) {
        throw new TRPCError({
          code: "BAD_GATEWAY",
          message: erro instanceof Error ? erro.message : "Não foi possível ler o cadastro do MubiSys.",
        });
      }

      if (lote.proximaPagina !== null) {
        return {
          ...lote,
          telefonesAtualizados: null,
          fornecedoresComDadosCadastrais: null,
          fornecedoresSemCorrespondencia: null,
          fornecedoresSemTelefoneValido: null,
        };
      }

      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco de dados indisponível." });

      const [fornecedores, clientes] = await Promise.all([
        carregarFornecedoresCalculados(db),
        db.select({
          nomeFantasia: mubisysClientesCache.nomeFantasia,
          razaoSocial: mubisysClientesCache.razaoSocial,
          cnpjCpf: mubisysClientesCache.cnpjCpf,
          telefone: mubisysClientesCache.telefone,
          email: mubisysClientesCache.email,
          logradouro: mubisysClientesCache.logradouro,
          numero: mubisysClientesCache.numero,
          complemento: mubisysClientesCache.complemento,
          bairro: mubisysClientesCache.bairro,
          cep: mubisysClientesCache.cep,
          cidade: mubisysClientesCache.cidade,
          estado: mubisysClientesCache.estado,
        }).from(mubisysClientesCache).orderBy(mubisysClientesCache.id),
      ]);

      const cadastroPorNome = indexarCadastroMubisys(clientes);

      const valores = fornecedores.flatMap(f => {
        const telefone = cadastroPorNome.telefonePorNome.get(f.chave);
        if (!telefone) return [];
        return [{
          empresaChave: f.chave,
          empresaNome: f.nome,
          token: crypto.randomBytes(16).toString("hex"),
          telefoneContato: telefone,
          whatsapp: telefone,
        }];
      });

      if (valores.length > 0) {
        await db.insert(guiaFornecedoresQuestionarios).values(valores).onConflictDoUpdate({
          target: guiaFornecedoresQuestionarios.empresaChave,
          set: {
            telefoneContato: sql`excluded.telefone_contato`,
            whatsapp: sql`excluded.whatsapp`,
            updatedAt: sql`now()`,
          },
        });
      }

      const fornecedoresComDadosCadastrais = fornecedores.filter(f => {
        const cliente = cadastroPorNome.porNome.get(f.chave);
        return !!cliente && !!(
          cliente.nomeFantasia || cliente.razaoSocial || cliente.cnpjCpf || cliente.email || cliente.logradouro || cliente.numero || cliente.bairro
          || cliente.cep || cliente.cidade || cliente.estado
        );
      }).length;
      const fornecedoresSemCorrespondencia = fornecedores.filter(f => !cadastroPorNome.porNome.has(f.chave)).length;
      const fornecedoresSemTelefoneValido = fornecedores.filter(f =>
        cadastroPorNome.porNome.has(f.chave) && !cadastroPorNome.telefonePorNome.has(f.chave)
      ).length;

      return {
        ...lote,
        telefonesAtualizados: valores.length,
        fornecedoresComDadosCadastrais,
        fornecedoresSemCorrespondencia,
        fornecedoresSemTelefoneValido,
      };
    }),

  /** Lista todos os questionários dos parceiros ativos, gerando tokens automaticamente
   * para quem ainda não tem link gerado, e consolidando métricas para o painel. */
  listarQuestionarios: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) {
      return {
        metricas: { total: 0, enviados: 0, preenchidos: 0, pendentes: 0, taxaAdesaoPct: 0 },
        lista: [],
      };
    }

    const [fornecedores, questionariosExistentes, historicoVendedores, cadastrosMubisys] = await Promise.all([
      carregarFornecedoresCalculados(db),
      db.select().from(guiaFornecedoresQuestionarios),
      db.select({
        id: historicoOs.id,
        empresa: historicoOs.empresa,
        vendedor: historicoOs.vendedor,
        dataAprovacao: historicoOs.dataAprovacao,
        mes: historicoOs.mes,
        ano: historicoOs.ano,
        tipoOs: historicoOs.tipoOs,
        status: historicoOs.status,
      }).from(historicoOs),
      db.select({
        nomeFantasia: mubisysClientesCache.nomeFantasia,
        razaoSocial: mubisysClientesCache.razaoSocial,
        cnpjCpf: mubisysClientesCache.cnpjCpf,
        telefone: mubisysClientesCache.telefone,
        email: mubisysClientesCache.email,
        logradouro: mubisysClientesCache.logradouro,
        numero: mubisysClientesCache.numero,
        complemento: mubisysClientesCache.complemento,
        bairro: mubisysClientesCache.bairro,
        cep: mubisysClientesCache.cep,
        cidade: mubisysClientesCache.cidade,
        estado: mubisysClientesCache.estado,
      }).from(mubisysClientesCache).orderBy(mubisysClientesCache.id),
    ]);

    const ultimoVendedorPorChave = obterUltimoVendedorPorCliente(historicoVendedores);
    const cadastroMubisysPorNome = indexarCadastroMubisys(cadastrosMubisys).porNome;
    const mapaQ = new Map(questionariosExistentes.map(q => [q.empresaChave, q]));
    const novosParaInserir: Array<typeof guiaFornecedoresQuestionarios.$inferInsert> = [];

    for (const f of fornecedores) {
      if (!mapaQ.has(f.chave)) {
        const token = crypto.randomBytes(16).toString("hex");
        novosParaInserir.push({
          empresaChave: f.chave,
          empresaNome: f.nome,
          token,
          status: "pendente",
          telefoneContato: f.telefone,
          whatsapp: f.telefone,
        });
      }
    }

    if (novosParaInserir.length > 0) {
      const inseridos = await db.insert(guiaFornecedoresQuestionarios)
        .values(novosParaInserir)
        .onConflictDoNothing()
        .returning();
      for (const item of inseridos) {
        mapaQ.set(item.empresaChave, item);
      }
    }

    const lista = fornecedores.map(f => {
      const q = mapaQ.get(f.chave);
      const cadastroMubisys = cadastroMubisysPorNome.get(f.chave);
      const produtos = parseJsonArraySafe(q?.produtos);
      const outrosProdutos = parseJsonArraySafe(q?.outrosProdutos);
      return {
        empresaChave: f.chave,
        empresaNome: f.nome,
        cadastroMubisys: cadastroMubisys ? {
          nomeFantasia: cadastroMubisys.nomeFantasia,
          razaoSocial: cadastroMubisys.razaoSocial,
          cnpjCpf: cadastroMubisys.cnpjCpf,
          email: cadastroMubisys.email,
          endereco: formatarEnderecoMubisys(cadastroMubisys),
        } : null,
        cidade: f.cidade,
        estado: f.estado,
        ultimoVendedor: ultimoVendedorPorChave.get(f.chave) ?? null,
        telefone: q?.whatsapp ?? q?.telefoneContato ?? f.telefone,
        token: q?.token ?? "",
        status: (q?.status ?? "pendente") as "pendente" | "enviado" | "preenchido",
        logoUrl: q?.logoUrl ?? null,
        abrangenciaAtendimento: obterAbrangenciaAtendimento(q),
        modalidadeAtendimento: obterModalidadeAtendimento(q),
        atendeCidadesVizinhas: q?.atendeCidadesVizinhas ?? false,
        raioAtendimentoKm: q?.raioAtendimentoKm ?? null,
        cidadesAtendidas: textoCidadesAtendidas(q),
        produtos,
        outrosProdutos,
        telefoneContato: q?.telefoneContato ?? q?.whatsapp ?? f.telefone,
        whatsapp: q?.whatsapp ?? q?.telefoneContato ?? f.telefone,
        instagram: q?.instagram ?? null,
        site: q?.site ?? null,
        descricao: q?.descricao ?? null,
        enviadoEm: q?.enviadoEm ?? null,
        preenchidoEm: q?.preenchidoEm ?? null,
      };
    });

    const total = lista.length;
    const preenchidos = lista.filter(i => i.status === "preenchido").length;
    const enviados = lista.filter(i => i.status === "enviado").length;
    const pendentes = lista.filter(i => i.status === "pendente").length;
    const taxaAdesaoPct = total > 0 ? Math.round((preenchidos / total) * 100) : 0;

    return {
      metricas: { total, enviados, preenchidos, pendentes, taxaAdesaoPct },
      lista,
    };
  }),

  /** Atualiza o marcador interno do convite; chamadas antigas continuam marcando como enviado. */
  marcarQuestionarioEnviado: protectedProcedure
    .input(z.object({ empresaChave: z.string().trim().min(1), enviado: z.boolean().optional() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB indisponível");
      const agora = new Date();
      const enviado = input.enviado ?? true;
      await db.update(guiaFornecedoresQuestionarios)
        .set({
          status: enviado ? "enviado" : "pendente",
          enviadoEm: enviado ? agora : null,
          updatedAt: agora,
        })
        .where(and(
          eq(guiaFornecedoresQuestionarios.empresaChave, input.empresaChave),
          ne(guiaFornecedoresQuestionarios.status, "preenchido"),
        ));
      return { ok: true };
    }),

  /** Permite ao administrador editar/salvar os dados de perfil do parceiro diretamente pelo Radrasys. */
  salvarQuestionarioAdmin: protectedProcedure
    .input(z.object({
      empresaChave: z.string().trim().min(1),
      logoUrl: z.string().nullable().optional(),
      abrangenciaAtendimento: z.enum(ABRANGENCIAS_ATENDIMENTO).optional(),
      modalidadeAtendimento: z.enum(MODALIDADES_ATENDIMENTO).nullable().optional(),
      atendeCidadesVizinhas: z.boolean().optional(),
      raioAtendimentoKm: z.number().int().min(0).max(2000).nullable().optional(),
      cidadesAtendidas: z.string().nullable().optional(),
      produtos: z.array(z.string()),
      outrosProdutos: z.array(z.string()).optional(),
      telefoneContato: z.string().nullable().optional(),
      whatsapp: z.string().nullable().optional(),
      instagram: z.string().nullable().optional(),
      site: z.string().nullable().optional(),
      descricao: z.string().nullable().optional(),
      marcarComoPreenchido: z.boolean().default(true),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB indisponível");
      const agora = new Date();
      const abrangencia = input.abrangenciaAtendimento ?? obterAbrangenciaAtendimento(input);
      const modalidade = input.modalidadeAtendimento ?? obterModalidadeAtendimento(input);
      if ((abrangencia === "estado" || abrangencia === "brasil") && !modalidade) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Selecione a modalidade de instalação do parceiro." });
      }
      await db.update(guiaFornecedoresQuestionarios)
        .set({
          logoUrl: input.logoUrl || null,
          ...salvarCamposAbrangencia(abrangencia, modalidade),
          produtos: JSON.stringify(input.produtos),
          outrosProdutos: JSON.stringify(input.outrosProdutos ?? []),
          telefoneContato: input.telefoneContato || null,
          whatsapp: input.whatsapp || null,
          instagram: input.instagram || null,
          site: input.site || null,
          descricao: input.descricao || null,
          status: input.marcarComoPreenchido ? "preenchido" : undefined,
          preenchidoEm: input.marcarComoPreenchido ? agora : undefined,
          updatedAt: agora,
        })
        .where(eq(guiaFornecedoresQuestionarios.empresaChave, input.empresaChave));
      return { ok: true };
    }),

  /** Consulta pública do questionário pelo token exclusivo do parceiro (sem login). */
  obterQuestionarioPublico: publicProcedure
    .input(z.object({ token: z.string().trim().min(8) }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB indisponível" });

      const [q] = await db.select().from(guiaFornecedoresQuestionarios)
        .where(eq(guiaFornecedoresQuestionarios.token, input.token))
        .limit(1);

      if (!q) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Questionário não encontrado ou link inválido.",
        });
      }

      const fornecedores = await carregarFornecedoresCalculados(db);
      const achado = fornecedores.find(f => f.chave === q.empresaChave);

      return {
        empresaNome: q.empresaNome,
        cidade: achado?.cidade ?? "",
        estado: achado?.estado ?? "",
        token: q.token,
        status: q.status,
        logoUrl: q.logoUrl,
        abrangenciaAtendimento: obterAbrangenciaAtendimento(q),
        modalidadeAtendimento: obterModalidadeAtendimento(q),
        atendeCidadesVizinhas: q.atendeCidadesVizinhas,
        raioAtendimentoKm: q.raioAtendimentoKm,
        cidadesAtendidas: textoCidadesAtendidas(q),
        produtos: parseJsonArraySafe(q.produtos),
        outrosProdutos: parseJsonArraySafe(q.outrosProdutos),
        telefoneContato: q.telefoneContato ?? achado?.telefone ?? null,
        whatsapp: q.whatsapp ?? achado?.telefone ?? null,
        instagram: q.instagram,
        site: q.site,
        descricao: q.descricao,
        preenchidoEm: q.preenchidoEm,
      };
    }),

  /** Submissão pública do questionário pelo fornecedor parceiro. */
  responderQuestionarioPublico: publicProcedure
    .input(z.object({
      token: z.string().trim().min(8),
      logoUrl: z.string().nullable().optional(),
      abrangenciaAtendimento: z.enum(ABRANGENCIAS_ATENDIMENTO).optional(),
      modalidadeAtendimento: z.enum(MODALIDADES_ATENDIMENTO).nullable().optional(),
      atendeCidadesVizinhas: z.boolean().optional(),
      raioAtendimentoKm: z.number().int().min(0).max(2000).nullable().optional(),
      cidadesAtendidas: z.string().nullable().optional(),
      produtos: z.array(z.string()),
      outrosProdutos: z.array(z.string()).optional(),
      telefoneContato: z.string().nullable().optional(),
      whatsapp: z.string().nullable().optional(),
      instagram: z.string().nullable().optional(),
      site: z.string().nullable().optional(),
      descricao: z.string().nullable().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB indisponível" });

      const [q] = await db.select().from(guiaFornecedoresQuestionarios)
        .where(eq(guiaFornecedoresQuestionarios.token, input.token))
        .limit(1);

      if (!q) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Questionário não encontrado." });
      }

      const agora = new Date();
      const abrangencia = input.abrangenciaAtendimento ?? obterAbrangenciaAtendimento(input);
      const modalidade = input.modalidadeAtendimento ?? obterModalidadeAtendimento(input);
      if ((abrangencia === "estado" || abrangencia === "brasil") && !modalidade) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Selecione a modalidade de instalação do parceiro." });
      }
      await db.update(guiaFornecedoresQuestionarios)
        .set({
          logoUrl: input.logoUrl || q.logoUrl || null,
          ...salvarCamposAbrangencia(abrangencia, modalidade),
          produtos: JSON.stringify(input.produtos),
          outrosProdutos: JSON.stringify(input.outrosProdutos ?? []),
          telefoneContato: input.telefoneContato || null,
          whatsapp: input.whatsapp || null,
          instagram: input.instagram || null,
          site: input.site || null,
          descricao: input.descricao || null,
          status: "preenchido",
          preenchidoEm: agora,
          updatedAt: agora,
        })
        .where(eq(guiaFornecedoresQuestionarios.token, input.token));

      return { ok: true, preenchidoEm: agora };
    }),

  /** Upload seguro de logo pelo parceiro para o UploadThing. */
  uploadLogoPublico: publicProcedure
    .input(z.object({
      token: z.string().trim().min(8),
      base64: z.string().min(10),
      contentType: z.string().default("image/png"),
      nomeArquivo: z.string().default("logo.png"),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB indisponível" });

      const [q] = await db.select().from(guiaFornecedoresQuestionarios)
        .where(eq(guiaFornecedoresQuestionarios.token, input.token))
        .limit(1);

      if (!q) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Questionário não encontrado." });
      }

      const limpo = input.base64.replace(/^data:[^;]+;base64,/, "");
      const buffer = Buffer.from(limpo, "base64");

      if (buffer.length > 5 * 1024 * 1024) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Arquivo excede o limite máximo de 5MB." });
      }

      const tokenUt = uploadThingToken();
      let logoUrl = "";

      if (tokenUt) {
        const ext = input.nomeArquivo.split(".").pop() || "png";
        const relKey = `guia-parceiros/logo-${q.token}.${ext}`;
        const upload = await storagePut(relKey, buffer, input.contentType);
        logoUrl = upload.url;
      } else {
        // Fallback para data URL se UploadThing não estiver configurado em desenvolvimento
        logoUrl = `data:${input.contentType};base64,${limpo}`;
      }

      await db.update(guiaFornecedoresQuestionarios)
        .set({ logoUrl, updatedAt: new Date() })
        .where(eq(guiaFornecedoresQuestionarios.token, input.token));

      return { logoUrl };
    }),
});
