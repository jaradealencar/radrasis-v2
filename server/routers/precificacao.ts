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
  incluirCustosTrabalhistasNoRateio,
  ocultarRemuneracaoNoEstado,
  preservarRemuneracaoArmazenada,
  lerRegistroPrecificacaoCompartilhada,
  listarColaboradoresAtivosPrecificacao,
  usuarioTemRemuneracaoRestrita,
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

function arrayStringsDoEstado(estado: Record<string, unknown>, chave: string) {
  const valor = estado[chave];
  return Array.isArray(valor)
    ? valor.filter((item): item is string => typeof item === "string" && item.trim() !== "")
    : [];
}

function listarCentrosComProcessos(estado: Record<string, unknown>) {
  if (!Array.isArray(estado.centers)) return [];
  return estado.centers.flatMap(centro => {
    if (!ehObjetoJson(centro)) return [];
    const nome = typeof centro.name === "string" ? centro.name.trim() : "";
    const processos = Array.isArray(centro.processes)
      ? centro.processes.flatMap(processo => {
          if (!ehObjetoJson(processo)) return [];
          const nomeProcesso = typeof processo.name === "string" ? processo.name.trim() : "";
          return nomeProcesso ? [nomeProcesso] : [];
        })
      : [];
    return nome && processos.length ? [{ nome, processos }] : [];
  });
}

function numeroIdentificacao(value: unknown): string | null {
  const text = String(value ?? "").trim();
  if (!/^\d+$/.test(text)) return null;
  const valueAsNumber = Number(text);
  return Number.isSafeInteger(valueAsNumber) && valueAsNumber > 0
    ? String(valueAsNumber)
    : null;
}

function estadoComHistoricoDeColaboradores(
  estadoRecebido: Record<string, unknown>,
  estadoAnterior: Record<string, unknown> | null,
  excluirIds: string[] = [],
  numerosAdicionais: unknown[] = []
): Record<string, unknown> {
  const estados = estadoAnterior ? [estadoAnterior, estadoRecebido] : [estadoRecebido];
  const idsExcluidos = new Set([
    ...estados.flatMap(estado => arrayStringsDoEstado(estado, "deletedEmployeeIds")),
    ...excluirIds,
  ]);
  const numerosUsados = new Set([
    ...estados
      .flatMap(estado => arrayStringsDoEstado(estado, "usedEmployeeNumbers"))
      .map(numeroIdentificacao)
      .filter((numero): numero is string => numero !== null),
    ...numerosAdicionais
      .map(numeroIdentificacao)
      .filter((numero): numero is string => numero !== null),
  ]);

  for (const estado of estados) {
    if (!Array.isArray(estado.employees)) continue;
    for (const colaborador of estado.employees) {
      if (!ehObjetoJson(colaborador)) continue;
      const numero = numeroIdentificacao(colaborador.number);
      if (numero) numerosUsados.add(numero);
    }
  }

  const estado = { ...estadoRecebido };
  if (Array.isArray(estado.employees)) {
    estado.employees = estado.employees.filter(colaborador =>
      !ehObjetoJson(colaborador) || !idsExcluidos.has(String(colaborador.id ?? ""))
    );
  }
  if (Array.isArray(estado.centers)) {
    estado.centers = estado.centers.map(centro => {
      if (!ehObjetoJson(centro) || !Array.isArray(centro.processes)) return centro;
      return {
        ...centro,
        processes: centro.processes.map(processo => {
          if (!ehObjetoJson(processo) || !Array.isArray(processo.workforceSlots)) return processo;
          return {
            ...processo,
            workforceSlots: processo.workforceSlots.map(posto => {
              if (!ehObjetoJson(posto) || !Array.isArray(posto.employeeIds)) return posto;
              return {
                ...posto,
                employeeIds: posto.employeeIds.filter(id => !idsExcluidos.has(String(id))),
              };
            }),
          };
        }),
      };
    });
  }
  if (ehObjetoJson(estado.expedition) && Array.isArray(estado.expedition.workforceSlots)) {
    estado.expedition = {
      ...estado.expedition,
      workforceSlots: estado.expedition.workforceSlots.map(posto => {
        if (!ehObjetoJson(posto) || !Array.isArray(posto.employeeIds)) return posto;
        return {
          ...posto,
          employeeIds: posto.employeeIds.filter(id => !idsExcluidos.has(String(id))),
        };
      }),
    };
  }

  estado.deletedEmployeeIds = [...idsExcluidos];
  estado.usedEmployeeNumbers = [...numerosUsados].sort((left, right) => Number(left) - Number(right));
  return estado;
}

function validarNumerosDeIdentificacao(
  estadoRecebido: Record<string, unknown>,
  estadoAnterior: Record<string, unknown>
): void {
  const numeroPorId = new Map<string, string>();
  const numerosUsados = new Set(
    arrayStringsDoEstado(estadoAnterior, "usedEmployeeNumbers")
      .map(numeroIdentificacao)
      .filter((numero): numero is string => numero !== null)
  );
  if (Array.isArray(estadoAnterior.employees)) {
    estadoAnterior.employees.forEach(colaborador => {
      if (!ehObjetoJson(colaborador)) return;
      const id = String(colaborador.id ?? "");
      const numero = numeroIdentificacao(colaborador.number);
      if (!id || !numero) return;
      numeroPorId.set(id, numero);
      numerosUsados.add(numero);
    });
  }
  if (!Array.isArray(estadoRecebido.employees)) return;
  estadoRecebido.employees.forEach(colaborador => {
    if (!ehObjetoJson(colaborador)) return;
    const id = String(colaborador.id ?? "");
    const numero = numeroIdentificacao(colaborador.number);
    if (!id || !numero) return;
    const numeroAnterior = numeroPorId.get(id);
    if (numeroAnterior && numeroAnterior !== numero) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "O número de identificação do colaborador é permanente e não pode ser alterado.",
      });
    }
    if (!numeroAnterior && numerosUsados.has(numero)) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "O número " + numero + " já foi utilizado e não pode ser atribuído novamente.",
      });
    }
  });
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
    const ocultarRemuneracoes = usuarioTemRemuneracaoRestrita(ctx.user);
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
        ocultarRemuneracoes,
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
      estado: ocultarRemuneracoes
        ? ocultarRemuneracaoNoEstado(registro.state)
        : registro.state,
      criadoPor: registro.createdBy,
      compartilhadoCom: canManageSharing ? registro.sharedWith : [],
      versao: registro.revision,
      atualizadoEm: new Date(registro.updatedAt),
      atualizadoPorNome: autorAtualizacao?.name ?? null,
      canManageSharing,
      ocultarRemuneracoes,
    };
  }),

  listarProcessos: protectedProcedure.query(async ({ ctx }) => {
    const db = await obterBanco();
    const armazenamento = await carregarRegistro(db);
    if (!armazenamento.linhaExiste) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "O armazenamento compartilhado da Precificação ainda não foi inicializado.",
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
      if (!podeGerenciar(ctx.user.role)) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Peça ao responsável para compartilhar a página de Precificação.",
        });
      }
      return { configurado: false, centros: [] };
    }

    const temAcesso =
      podeGerenciar(ctx.user.role) ||
      registro.createdBy === ctx.user.id ||
      registro.sharedWith.includes(ctx.user.id);
    if (!temAcesso) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "Peça ao responsável para compartilhar a página de Precificação.",
      });
    }

    return {
      configurado: true,
      centros: listarCentrosComProcessos(registro.state),
    };
  }),

  listarColaboradores: protectedProcedure.query(async () => {
    const db = await obterBanco();
    const armazenamento = await carregarRegistro(db);
    if (armazenamento.blocoInvalido) {
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "Os dados da Precificação estão inválidos e precisam de revisão.",
      });
    }
    return armazenamento.registro
      ? listarColaboradoresAtivosPrecificacao(armazenamento.registro.state)
      : [];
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

  deleteEmployee: protectedProcedure
    .input(
      z.object({
        employeeId: z.string().min(1).max(128),
        employeeNumber: z.string().max(32).optional(),
        estado: z.record(z.string(), z.unknown()),
        versaoEsperada: z.number().int().min(0),
      })
    )
    .mutation(async ({ input, ctx }) => {
      if (usuarioTemRemuneracaoRestrita(ctx.user)) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Esta conta não pode excluir cadastros de colaboradores.",
        });
      }
      const db = await obterBanco();
      for (let tentativa = 0; tentativa < 4; tentativa += 1) {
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
        const temAcesso =
          podeGerenciar(ctx.user.role) ||
          registro.createdBy === ctx.user.id ||
          registro.sharedWith.includes(ctx.user.id);
        if (!temAcesso) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "Peça ao responsável para compartilhar a página com sua conta.",
          });
        }

        const estadoBase = registro.revision === input.versaoEsperada
          ? input.estado
          : registro.state;
        const colaboradorSalvo = Array.isArray(registro.state.employees)
          ? registro.state.employees.find(colaborador =>
              ehObjetoJson(colaborador) && String(colaborador.id ?? "") === input.employeeId
            )
          : null;
        const numeroSalvo = ehObjetoJson(colaboradorSalvo)
          ? colaboradorSalvo.number
          : input.employeeNumber;
        const estado = incluirCustosTrabalhistasNoRateio(
          estadoComHistoricoDeColaboradores(
            estadoBase,
            registro.state,
            [input.employeeId],
            [numeroSalvo, input.employeeNumber]
          )
        );
        validarNumerosDeIdentificacao(estado, registro.state);
        const bytes = Buffer.byteLength(JSON.stringify(estado), "utf8");
        if (bytes > MAX_ESTADO_BYTES) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Os dados desta página excedem o limite de salvamento.",
          });
        }

        const agora = new Date().toISOString();
        const atualizado: RegistroPrecificacaoCompartilhada = {
          ...registro,
          state: estado,
          updatedBy: ctx.user.id,
          revision: registro.revision + 1,
          updatedAt: agora,
        };
        try {
          await persistirRegistro(db, atualizado, registro.revision);
          return {
            estado,
            versao: atualizado.revision,
            atualizadoEm: new Date(agora),
            atualizadoPorNome: ctx.user.name,
            ocultarRemuneracoes: false,
          };
        } catch (erro) {
          if (!(erro instanceof TRPCError) || erro.code !== "CONFLICT") throw erro;
        }
      }
      conflitoVersao();
    }),

  saveState: protectedProcedure
    .input(
      z.object({
        estado: z.record(z.string(), z.unknown()),
        versaoEsperada: z.number().int().min(0),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const ocultarRemuneracoes = usuarioTemRemuneracaoRestrita(ctx.user);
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
        let estado = incluirCustosTrabalhistasNoRateio(
          estadoComHistoricoDeColaboradores(input.estado, null)
        );
        if (ocultarRemuneracoes) {
          const preservado = preservarRemuneracaoArmazenada(estado, {});
          if (!preservado) {
            throw new TRPCError({
              code: "FORBIDDEN",
              message:
                "A conta não pode inicializar dados de remuneração.",
            });
          }
          estado = preservado;
        }
        if (Buffer.byteLength(JSON.stringify(estado), "utf8") > MAX_ESTADO_BYTES) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Os dados desta página excedem o limite de salvamento.",
          });
        }
        const agora = new Date().toISOString();
        const criado: RegistroPrecificacaoCompartilhada = {
          schemaVersion: 1,
          state: estado,
          createdBy: ctx.user.id,
          updatedBy: ctx.user.id,
          sharedWith: [],
          revision: 1,
          updatedAt: agora,
        };
        await persistirRegistro(db, criado, 0);
        return {
          estado: ocultarRemuneracoes
            ? ocultarRemuneracaoNoEstado(estado)
            : estado,
          versao: criado.revision,
          atualizadoEm: new Date(agora),
          atualizadoPorNome: ctx.user.name,
          ocultarRemuneracoes,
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

      validarNumerosDeIdentificacao(input.estado, registro.state);
      let estado = incluirCustosTrabalhistasNoRateio(
        estadoComHistoricoDeColaboradores(input.estado, registro.state)
      );
      if (ocultarRemuneracoes) {
        const preservado = preservarRemuneracaoArmazenada(estado, registro.state);
        if (!preservado) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message:
              "A conta não pode editar ou remover remunerações cadastradas.",
          });
        }
        estado = preservado;
      }
      if (Buffer.byteLength(JSON.stringify(estado), "utf8") > MAX_ESTADO_BYTES) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Os dados desta página excedem o limite de salvamento.",
        });
      }

      const agora = new Date().toISOString();
      const atualizado: RegistroPrecificacaoCompartilhada = {
        ...registro,
        state: estado,
        updatedBy: ctx.user.id,
        revision: registro.revision + 1,
        updatedAt: agora,
      };
      await persistirRegistro(db, atualizado, input.versaoEsperada);
      return {
        estado: ocultarRemuneracoes
          ? ocultarRemuneracaoNoEstado(estado)
          : estado,
        versao: atualizado.revision,
        atualizadoEm: new Date(agora),
        atualizadoPorNome: ctx.user.name,
        ocultarRemuneracoes,
      };
    }),
});
