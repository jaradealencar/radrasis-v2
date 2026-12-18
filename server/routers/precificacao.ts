import { TRPCError } from "@trpc/server";
import { and, asc, eq, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { estudioConfiguracoes, user as userTable } from "../../drizzle/schema";
import {
  ESTUDIO_CONFIGURACAO_CHAVE_PRECIFICACAO,
  ESTUDIO_CONFIGURACAO_ID,
  ehObjetoJson,
} from "../services/estudioConfigCompartilhada";
import {
  lerRegistroPrecificacaoCompartilhada,
  type RegistroPrecificacaoCompartilhada,
} from "../services/precificacaoCompartilhada";
import { protectedProcedure, requireRole, router } from "../_core/trpc";
import { getDb } from "../db/db";

const MAX_ESTADO_BYTES = 500_000;
const podeGerenciar = (role: string) =>
  ["admin", "master", "gestor"].includes(role);
const gerenciadorProcedure = protectedProcedure.use(
  requireRole("admin", "master", "gestor")
);

async function obterBanco() {
  const db = await getDb();
  if (!db)
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Banco de dados indisponível.",
    });
  return db;
}

function conflitoVersao(): never {
  throw new TRPCError({
    code: "CONFLICT",
    message:
      "Outra pessoa salvou uma versão mais recente. Atualize a página antes de continuar.",
  });
}

async function carregarRegistro(db: Awaited<ReturnType<typeof obterBanco>>) {
  const [linha] = await db
    .select({ configuracao: estudioConfiguracoes.configuracaoJson })
    .from(estudioConfiguracoes)
    .where(eq(estudioConfiguracoes.id, ESTUDIO_CONFIGURACAO_ID))
    .limit(1);
  const configuracao = linha?.configuracao;
  const configuracaoInvalida = Boolean(linha && !ehObjetoJson(configuracao));
  const temBloco =
    ehObjetoJson(configuracao) &&
    Object.hasOwn(configuracao, ESTUDIO_CONFIGURACAO_CHAVE_PRECIFICACAO);
  const registro = lerRegistroPrecificacaoCompartilhada(configuracao);
  return {
    linhaExiste: Boolean(linha),
    registro,
    blocoInvalido: configuracaoInvalida || (temBloco && !registro),
  };
}

/** Atualiza só a chave da Precificação e compara a versão no próprio UPDATE. */
async function persistirRegistro(
  db: Awaited<ReturnType<typeof obterBanco>>,
  registro: RegistroPrecificacaoCompartilhada,
  revisaoEsperada: number
): Promise<void> {
  const serializado = JSON.stringify(registro);
  const [atualizado] = await db
    .update(estudioConfiguracoes)
    .set({
      configuracaoJson: sql`jsonb_set(
        COALESCE(${estudioConfiguracoes.configuracaoJson}, '{}'::jsonb),
        '{__precificacao_v1}',
        ${serializado}::jsonb,
        true
      )`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(estudioConfiguracoes.id, ESTUDIO_CONFIGURACAO_ID),
        sql`COALESCE(${estudioConfiguracoes.configuracaoJson}->'__precificacao_v1'->>'revision', '0') = ${String(revisaoEsperada)}`
      )
    )
    .returning({ id: estudioConfiguracoes.id });
  if (atualizado) return;
  conflitoVersao();
}

export const precificacaoRouter = router({
  hasAccess: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return false;
    const armazenamento = await carregarRegistro(db);
    if (!armazenamento.linhaExiste || armazenamento.blocoInvalido) return false;
    if (podeGerenciar(ctx.user.role)) return true;
    const registro = armazenamento.registro;
    return Boolean(
      registro &&
        (registro.createdBy === ctx.user.id ||
          registro.sharedWith.includes(ctx.user.id))
    );
  }),

  getSharedState: protectedProcedure.query(async ({ ctx }) => {
    const db = await obterBanco();
    const armazenamento = await carregarRegistro(db);
    if (!armazenamento.linhaExiste) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "O armazenamento compartilhado do CPQ ainda não foi inicializado.",
      });
    }
    if (armazenamento.blocoInvalido) {
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "Os dados da Precificação estão inválidos e precisam de revisão.",
      });
    }
    const registro = armazenamento.registro;
    const canManageSharing = podeGerenciar(ctx.user.role);
    if (!registro) {
      if (!canManageSharing) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message:
            "Peça ao responsável para compartilhar a página com sua conta.",
        });
      }
      return {
        estado: null,
        criadoPor: ctx.user.id,
        compartilhadoCom: [],
        versao: 0,
        atualizadoEm: null,
        atualizadoPorNome: null,
        canManageSharing,
      };
    }

    const temAcesso =
      canManageSharing ||
      registro.createdBy === ctx.user.id ||
      registro.sharedWith.includes(ctx.user.id);
    if (!temAcesso) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message:
          "Peça ao responsável para compartilhar a página com sua conta.",
      });
    }

      const [autorAtualizacao] = await db
      .select({ name: userTable.name })
      .from(userTable)
      .where(eq(userTable.id, registro.updatedBy))
      .limit(1);

    return {
      estado: registro.state,
      criadoPor: registro.createdBy,
      compartilhadoCom: canManageSharing ? registro.sharedWith : [],
      versao: registro.revision,
      atualizadoEm: new Date(registro.updatedAt),
      atualizadoPorNome: autorAtualizacao?.name ?? null,
      canManageSharing,
    };
  }),

  listShareCandidates: gerenciadorProcedure.query(async ({ ctx }) => {
    const db = await obterBanco();
    const { registro } = await carregarRegistro(db);
    const idsCompartilhados = new Set(registro?.sharedWith ?? []);
    const usuarios = await db
      .select({ id: userTable.id, name: userTable.name, role: userTable.role })
      .from(userTable)
      .where(and(or(eq(userTable.banned, false), isNull(userTable.banned))))
      .orderBy(asc(userTable.name))
      .limit(500);
    return usuarios
      .filter(usuario => usuario.id !== ctx.user.id)
      .map(usuario => ({
        ...usuario,
        compartilhado: idsCompartilhados.has(usuario.id),
      }));
  }),

  changeShare: gerenciadorProcedure
    .input(
      z.object({
        userId: z.string().min(1).max(128),
        compartilhar: z.boolean(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const db = await obterBanco();
      const armazenamento = await carregarRegistro(db);
      if (!armazenamento.linhaExiste) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "O armazenamento compartilhado do CPQ ainda não foi inicializado.",
        });
      }
      if (armazenamento.blocoInvalido) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Os dados da Precificação estão inválidos e precisam de revisão.",
        });
      }
      const registro = armazenamento.registro;
      if (!registro) conflitoVersao();

      if (input.compartilhar) {
        const [destinatario] = await db
          .select({ id: userTable.id })
          .from(userTable)
          .where(
            and(
              eq(userTable.id, input.userId),
              or(eq(userTable.banned, false), isNull(userTable.banned))
            )
          )
          .limit(1);
        if (!destinatario) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Usuário ativo não encontrado.",
          });
        }
      }

      const compartilhadoCom = input.compartilhar
        ? Array.from(new Set([...registro.sharedWith, input.userId]))
        : registro.sharedWith.filter(id => id !== input.userId);
      const atualizado: RegistroPrecificacaoCompartilhada = {
        ...registro,
        sharedWith: compartilhadoCom,
        updatedBy: ctx.user.id,
        revision: registro.revision + 1,
        updatedAt: new Date().toISOString(),
      };
      await persistirRegistro(db, atualizado, registro.revision);
      return { compartilhadoCom };
    }),

  saveState: protectedProcedure
    .input(
      z.object({
        estado: z.record(z.string(), z.unknown()),
        versaoEsperada: z.number().int().min(0),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const bytes = Buffer.byteLength(JSON.stringify(input.estado), "utf8");
      if (bytes > MAX_ESTADO_BYTES) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Os dados desta página excedem o limite de salvamento.",
        });
      }

      const db = await obterBanco();
      const armazenamento = await carregarRegistro(db);
      if (!armazenamento.linhaExiste) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "O armazenamento compartilhado do CPQ ainda não foi inicializado.",
        });
      }
      if (armazenamento.blocoInvalido) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Os dados da Precificação estão inválidos e precisam de revisão.",
        });
      }
      const registro = armazenamento.registro;
      if (!registro) {
        if (!podeGerenciar(ctx.user.role) || input.versaoEsperada !== 0)
          conflitoVersao();
        const agora = new Date().toISOString();
        const criado: RegistroPrecificacaoCompartilhada = {
          schemaVersion: 1,
          state: input.estado,
          createdBy: ctx.user.id,
          updatedBy: ctx.user.id,
          sharedWith: [],
          revision: 1,
          updatedAt: agora,
        };
        await persistirRegistro(db, criado, 0);
        return {
          estado: input.estado,
          versao: criado.revision,
          atualizadoEm: new Date(agora),
          atualizadoPorNome: ctx.user.name,
        };
      }

      const temAcesso =
        podeGerenciar(ctx.user.role) ||
        registro.createdBy === ctx.user.id ||
        registro.sharedWith.includes(ctx.user.id);
      if (!temAcesso) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message:
            "Peça ao responsável para compartilhar a página com sua conta.",
        });
      }
      if (registro.revision !== input.versaoEsperada) conflitoVersao();

      const agora = new Date().toISOString();
      const atualizado: RegistroPrecificacaoCompartilhada = {
        ...registro,
        state: input.estado,
        updatedBy: ctx.user.id,
        revision: registro.revision + 1,
        updatedAt: agora,
      };
      await persistirRegistro(db, atualizado, input.versaoEsperada);
      return {
        estado: input.estado,
        versao: atualizado.revision,
        atualizadoEm: new Date(agora),
        atualizadoPorNome: ctx.user.name,
      };
    }),
});
