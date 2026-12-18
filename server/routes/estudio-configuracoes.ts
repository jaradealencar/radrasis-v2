import { fromNodeHeaders } from "better-auth/node";
import type { Express, Request, Response } from "express";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { estudioConfiguracoes } from "../../drizzle/schema";
import { auth } from "../_core/auth";
import { getDb } from "../db/db";
import {
  ESTUDIO_CONFIGURACAO_ID,
  ehObjetoJson,
  filtrarCamposCpq,
  lerRevisaoCpq,
  mesclarConfiguracaoCpq,
} from "../services/estudioConfigCompartilhada";
import { REGRAS_LEITURA_ARTE_PADRAO } from "../../shared/cpq-regras-leitura-padrao";
import { LARGURA_FAIXA_ARO_MAX_MM, LARGURA_FAIXA_ARO_MIN_MM, LARGURA_FAIXA_ARO_PADRAO_MM } from "../../shared/faixa-aro";

const CONFIGURACAO_PADRAO = {
  custoFixoPct: 40,
  vendedores: [] as string[],
  whatsappVendedores: {} as Record<string, string>,
  formasPagamento: { cartao: true, boleto: true, ted: true },
  jurosCartaoPct: [0, 0, 0, 0, 0, 0],
  papeisPeca: [
    "Face",
    "Fundo",
    "Lateral",
    "Pintura",
    "Iluminação",
    "Fixação",
    "Insumo fabricação",
    "Produtividade",
  ],
  regrasLeituraArte: REGRAS_LEITURA_ARTE_PADRAO,
  larguraFaixaAroMm: LARGURA_FAIXA_ARO_PADRAO_MM,
};

const configuracaoSchema = z
  .object({
    custoFixoPct: z.number().min(0).max(1000),
    vendedores: z.array(z.string().trim().min(1).max(120)).max(200),
    whatsappVendedores: z.record(z.string(), z.string().max(32)),
    formasPagamento: z
      .object({
        cartao: z.boolean(),
        boleto: z.boolean(),
        ted: z.boolean(),
      })
      .strict(),
    jurosCartaoPct: z.array(z.number().min(0).max(100)).length(6),
    papeisPeca: z.array(z.string().trim().min(1).max(120)).max(200),
    regrasLeituraArte: z.string().max(4000).default(REGRAS_LEITURA_ARTE_PADRAO),
    larguraFaixaAroMm: z.number().min(LARGURA_FAIXA_ARO_MIN_MM).max(LARGURA_FAIXA_ARO_MAX_MM).default(LARGURA_FAIXA_ARO_PADRAO_MM),
  })
  .strict();
const camposConfiguracaoCpq = new Set(Object.keys(CONFIGURACAO_PADRAO));

function mesmaOrigem(req: Request, res: Response): boolean {
  const origin = req.get("origin");
  if (!origin) return true;
  try {
    if (new URL(origin).host === req.get("host")) return true;
  } catch {
    // Origem malformada é rejeitada abaixo.
  }
  res
    .status(403)
    .json({ error: "A solicitação precisa vir do próprio sistema." });
  return false;
}

async function exigirSessao(req: Request, res: Response): Promise<boolean> {
  const sessao = await auth.api
    .getSession({ headers: fromNodeHeaders(req.headers) })
    .catch(() => null);
  if (sessao) return true;
  res
    .status(401)
    .json({
      error: "Entre no Radrasys para carregar e salvar as configurações.",
    });
  return false;
}

function registrarHandler(
  handler: (req: Request, res: Response) => Promise<void>
) {
  return (req: Request, res: Response) => {
    void handler(req, res).catch((error: unknown) => {
      console.error("[EstudioConfiguracoes] Falha na rota:", error);
      if (!res.headersSent)
        res
          .status(500)
          .json({ error: "Não foi possível salvar as configurações agora." });
    });
  };
}

/** Configuração comum do CPQ Letreiros Express, armazenada no Postgres do Radrasys. */
export function registrarRotasEstudioConfiguracoes(app: Express): void {
  app.get(
    "/api/letra-caixa/configuracoes/status",
    registrarHandler(verificarArmazenamentoConfiguracoes)
  );
  app.get(
    "/api/letra-caixa/configuracoes",
    registrarHandler(carregarConfiguracoes)
  );
  app.put(
    "/api/letra-caixa/configuracoes",
    registrarHandler(salvarConfiguracoes)
  );
}

/** Verificação somente leitura para confirmar a linha JSONB em produção. */
async function verificarArmazenamentoConfiguracoes(
  req: Request,
  res: Response
): Promise<void> {
  if (!mesmaOrigem(req, res) || !(await exigirSessao(req, res))) return;
  const db = await getDb();
  if (!db) {
    res.status(503).json({ ready: false });
    return;
  }

  try {
    const [linha] = await db
      .select({ configuracao: estudioConfiguracoes.configuracaoJson })
      .from(estudioConfiguracoes)
      .where(eq(estudioConfiguracoes.id, ESTUDIO_CONFIGURACAO_ID))
      .limit(1);
    res.setHeader("Cache-Control", "private, no-store");
    res.json({ ready: Boolean(linha && ehObjetoJson(linha.configuracao)) });
  } catch {
    res.status(503).json({ ready: false });
  }
}

async function carregarConfiguracoes(
  req: Request,
  res: Response
): Promise<void> {
  if (!mesmaOrigem(req, res) || !(await exigirSessao(req, res))) return;
  const db = await getDb();
  if (!db) {
    res.status(503).json({ error: "O banco de dados está indisponível." });
    return;
  }

  const [linha] = await db
    .select()
    .from(estudioConfiguracoes)
    .where(eq(estudioConfiguracoes.id, ESTUDIO_CONFIGURACAO_ID))
    .limit(1);
  const salvo = linha?.configuracaoJson;
  const revisao = lerRevisaoCpq(salvo);
  if (revisao === null) {
    res.status(503).json({ error: "A configuração compartilhada precisa ser revisada antes de ser usada." });
    return;
  }
  const configuracaoCpq = filtrarCamposCpq(salvo, camposConfiguracaoCpq);
  const combinado =
    {
      ...CONFIGURACAO_PADRAO,
      ...configuracaoCpq,
      formasPagamento: {
        ...CONFIGURACAO_PADRAO.formasPagamento,
        ...(typeof configuracaoCpq.formasPagamento === "object" &&
        configuracaoCpq.formasPagamento !== null
          ? configuracaoCpq.formasPagamento
          : {}),
      },
    };
  const validado = configuracaoSchema.safeParse(combinado);

  res.setHeader("Cache-Control", "private, no-store");
  res.json({
    config: validado.success ? validado.data : CONFIGURACAO_PADRAO,
    revision: revisao,
  });
}

async function salvarConfiguracoes(req: Request, res: Response): Promise<void> {
  if (!mesmaOrigem(req, res) || !(await exigirSessao(req, res))) return;
  const validado = z
    .object({
      config: configuracaoSchema,
      expectedRevision: z.number().int().min(0).optional(),
    })
    .strict()
    .safeParse(req.body);
  if (!validado.success) {
    res
      .status(400)
      .json({ error: "Confira os dados das configurações antes de salvar." });
    return;
  }

  const db = await getDb();
  if (!db) {
    res.status(503).json({ error: "O banco de dados está indisponível." });
    return;
  }

  const { config, expectedRevision } = validado.data;
  if (expectedRevision === undefined) {
    res.status(409).json({ error: "Atualize o CPQ para carregar a revisão compartilhada antes de salvar." });
    return;
  }
  let revisaoNova: number | null = null;
  let conflito = false;
  let configuracaoInvalida = false;

  await db.transaction(async tx => {
    const [linha] = await tx
      .select()
      .from(estudioConfiguracoes)
      .where(eq(estudioConfiguracoes.id, ESTUDIO_CONFIGURACAO_ID))
      .limit(1)
      .for("update");
    const revisaoAtual = lerRevisaoCpq(linha?.configuracaoJson);
    if (revisaoAtual === null) {
      configuracaoInvalida = true;
      return;
    }
    if (revisaoAtual !== expectedRevision) {
      conflito = true;
      return;
    }

    revisaoNova = revisaoAtual + 1;
    const configuracaoJson = mesclarConfiguracaoCpq(
      linha?.configuracaoJson,
      config,
      revisaoNova
    );
    if (linha) {
      await tx
        .update(estudioConfiguracoes)
        .set({ configuracaoJson, updatedAt: new Date() })
        .where(eq(estudioConfiguracoes.id, ESTUDIO_CONFIGURACAO_ID));
      return;
    }

    const [criada] = await tx
      .insert(estudioConfiguracoes)
      .values({ id: ESTUDIO_CONFIGURACAO_ID, configuracaoJson })
      .onConflictDoNothing({ target: estudioConfiguracoes.id })
      .returning({ id: estudioConfiguracoes.id });
    if (!criada) conflito = true;
  });

  if (configuracaoInvalida) {
    res.status(503).json({ error: "A configuração compartilhada precisa ser revisada antes de ser usada." });
    return;
  }
  if (conflito || revisaoNova === null) {
    res.status(409).json({ error: "Outra pessoa atualizou esta configuração. Recarregue o CPQ antes de salvar novamente." });
    return;
  }
  res.json({ success: true, revision: revisaoNova });
}
