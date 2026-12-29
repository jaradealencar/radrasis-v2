import { z } from "zod";
import { router, protectedProcedure, publicProcedure, adminProcedure, requireRole } from "../_core/trpc";
import { safeErrorType } from "../db/db-connection";
import {
  buscarOSMubiSys,
  identificarSetores,
  calcularPrazoEntrega,
  criarSetoresOrdem,
  criarOrdemProducao,
  getOrdemProducaoById,
  getOrdemProducaoPorOS,
  listarOrdensProducao,
  listarOrdensDespachadas,
  atualizarDataEntregaMubiSysPcp,
  listarOrdensAtivasParaReclassificar,
  verificarAtrasos,
  listarMotivosAtraso,
  seedFeriados,
  seedMotivosAtraso,
  deletarOrdemProducao,
  concluirOrdemManualPcp,
  sincronizarOrdemPcp,
  marcarOrdemComoDespachada,
  listarCapacidadesPcp,
  listarColaboradoresAtivosPcp,
  salvarCapacidadePcp,
  salvarColaboradorPadraoPcp,
  salvarCargaManualPcp,
  reagendarSetorPcp,
  editarOrdemPcp,
  liberarOrdemPcp,
  listarProcessosPcp,
  criarProcessoPcp,
  salvarVinculosProcessoPcp,
} from "../db/pcp-helpers";
import {
  listarOSMubiSys,
  buscarOSPorId,
  buscarOSPorNumero,
  urlOrdemServicoMubiSys,
  verificarConexaoMubiSys,
} from "../integrations/mubisys-client";
import { obterStatusSincronizacaoPcp } from "../sync/pcp-automatico";
import { listarTemposPrecificacaoParaPcp } from "../services/pcpProcessTime";

function temDataFaturamento(data: string | null | undefined): boolean {
  const valor = data?.trim();
  return Boolean(valor && !/^0000-00-00(?:$|[ T])/.test(valor));
}

export const pcpRouter = router({
  listarProcessos: protectedProcedure.query(async () => listarProcessosPcp()),
  listarTemposPrecificacao: protectedProcedure.query(async () =>
    listarTemposPrecificacaoParaPcp()
  ),

  criarProcesso: protectedProcedure
    .use(requireRole("admin", "master", "gestor"))
    .input(z.object({ nome: z.string().trim().min(1).max(128) }).strict())
    .mutation(async ({ input, ctx }) => criarProcessoPcp(
      input.nome,
      ctx.user.name ?? ctx.user.email ?? ctx.user.id,
    )),

  salvarVinculoProcesso: protectedProcedure
    .use(requireRole("admin", "master", "gestor"))
    .input(z.object({
      id: z.number().int().positive(),
      vinculos: z.array(z.object({
        precificacaoCentro: z.string().trim().min(1).max(128),
        precificacaoProcesso: z.string().trim().min(1).max(128),
      }).strict()).max(50),
    }).strict())
    .mutation(async ({ input }) => salvarVinculosProcessoPcp(
      input.id,
      input.vinculos,
    )),
  // Inicializar dados padrão (feriados e motivos)
  inicializar: protectedProcedure.mutation(async () => {
    try {
      await seedFeriados();
      await seedMotivosAtraso();
      return { success: true };
    } catch (error) {
      console.error("[PCP] Erro ao inicializar:", safeErrorType(error));
      throw new Error("Falha ao inicializar PCP");
    }
  }),

  // Criar ordem de produção a partir de número de OS
  criarOrdemPorOS: protectedProcedure
    .input(z.object({
      osNumero: z.string(),
      dataEntrada: z.date().optional(),
      clienteNome: z.string().optional(),
      descricaoPedido: z.string().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      try {
        // Verificar se já existe
        const existente = await getOrdemProducaoPorOS(input.osNumero);
        if (existente) return { success: true, ordem: existente, setoresConfig: {} };

        // Buscar dados no MubiSys
        const osCompleta = await buscarOSPorNumero(input.osNumero);
        if (osCompleta) {
          const syncStatus = await obterStatusSincronizacaoPcp();
          const resultado = await sincronizarOrdemPcp(
            osCompleta,
            syncStatus.implantadoEm,
            ctx.user.name ?? ctx.user.email ?? "sistema",
          );
          if (!resultado.ordem) throw new Error("OS cancelada ou indisponível para o PCP");
          await verificarAtrasos(resultado.ordem.id);
          return { success: true, ordem: resultado.ordem, setoresConfig: identificarSetores({
            id: String(osCompleta.id),
            numero: String(osCompleta.sequencial_ordem),
            cliente: { nome: osCompleta.cliente, id: String(osCompleta.cliente_id) },
            descricao: osCompleta.nome_trabalho || osCompleta.observacao_geral || "",
            dataCriacao: osCompleta.data_cadastro,
            itens: (osCompleta.itens || []).map((item) => ({
              descricao: item.descricao || item.item || "",
              material: item.item || undefined,
              modelo: item.modelo || undefined,
              variacao: item.variacao || undefined,
            })),
          }) };
        }

        let osMubisys = await buscarOSMubiSys(input.osNumero);
        
        // Se não encontrar no MubiSys, usar dados fornecidos ou criar com valores padrão
        if (!osMubisys) {
          console.warn("[PCP] MubiSys did not return the requested order.");
          osMubisys = {
            id: input.osNumero,
            numero: input.osNumero,
            cliente: {
              id: "desconhecido",
              nome: input.clienteNome || "Cliente Desconhecido",
            },
            descricao: input.descricaoPedido || "Pedido sem descrição",
            dataCriacao: new Date().toISOString(),
            dataEntrega: null,
            itens: [],
          };
        }
        if (temDataFaturamento(osMubisys.dataFaturamento)) {
          throw new Error("Esta O.S. já possui NF emitida e não pode ser incluída como nova ordem de produção.");
        }

        // Identificar setores
        const setoresConfig = identificarSetores(osMubisys);

        // Calcular prazo
        const dataEntrada = input.dataEntrada || new Date();
        const { dataPrazo, diasUteisTotais } = await calcularPrazoEntrega(
          dataEntrada,
          setoresConfig.temPintura,
          setoresConfig.temPvcExpandido ?? false,
          setoresConfig.temAcrilico ?? false
        );

        // Criar ordem
        const ordem = await criarOrdemProducao({
          osNumero: input.osNumero,
          clienteNome: osMubisys.cliente?.nome || "Cliente Desconhecido",
          clienteId: osMubisys.cliente?.id,
          descricaoPedido: osMubisys.descricao,
          dataEntrada,
          dataPrazo,
          diasUteisTotais,
          statusGeral: "nao_iniciado",
          temPintura: setoresConfig.temPintura,
          temPvcExpandido: setoresConfig.temPvcExpandido,
          temAcrilico: setoresConfig.temAcrilico,
          temGalvanizado: setoresConfig.temGalvanizado,
          temInox: setoresConfig.temInox,
          temPerfil: setoresConfig.temPerfil,
          temLed: setoresConfig.temLed,
          temAdesivo: setoresConfig.temAdesivo,
          temGabarito: setoresConfig.temGabarito,
          criadoPor: ctx.user.name ?? ctx.user.email ?? "sistema",
        });

        if (!ordem) {
          throw new Error("Falha ao criar ordem de produção");
        }
        await atualizarDataEntregaMubiSysPcp(ordem.id, osMubisys.dataEntrega);

        // Criar setores
        await criarSetoresOrdem(ordem.id, setoresConfig, dataPrazo, diasUteisTotais, dataEntrada);

        // Verificar atrasos
        await verificarAtrasos(ordem.id);

        return {
          success: true,
          ordem,
          setoresConfig,
        };
      } catch (error) {
        console.error("[PCP] Erro ao criar ordem:", safeErrorType(error));
        throw error;
      }
    }),

  // Listar ordens de produção
  listar: protectedProcedure
    .input(z.object({
      status: z.string().optional(),
      cliente: z.string().optional(),
    }).optional())
    .query(async ({ input }) => {
      return listarOrdensProducao(input);
    }),

  reclassificarOrdem: protectedProcedure
    .input(z.object({ ordemId: z.number().int().positive() }).strict())
    .mutation(async ({ input, ctx }) => {
      const ordem = await getOrdemProducaoById(input.ordemId);
      if (!ordem) throw new Error("O.S. não encontrada no PCP.");
      const os = ordem.mubisysOsId
        ? await buscarOSPorId(ordem.mubisysOsId)
        : await buscarOSPorNumero(ordem.osNumero);
      if (!os) throw new Error("O MubiSys não retornou essa O.S. para reclassificação.");
      const syncStatus = await obterStatusSincronizacaoPcp();
      await sincronizarOrdemPcp(os, syncStatus.implantadoEm, ctx.user.name ?? ctx.user.email ?? "sistema");
      return { success: true };
    }),

  reclassificarAtivas: protectedProcedure
    .input(z.object({ aposId: z.number().int().nonnegative().default(0) }).strict())
    .mutation(async ({ input, ctx }) => {
      const lote = await listarOrdensAtivasParaReclassificar(input.aposId, 6);
      let atualizadas = 0;
      let falhas = 0;
      const nomeUsuario = ctx.user.name ?? ctx.user.email ?? "sistema";
      const syncStatus = await obterStatusSincronizacaoPcp();
      for (const [indice, ordem] of lote.entries()) {
        if (indice > 0) await new Promise((resolve) => setTimeout(resolve, 2_300));
        try {
          const os = ordem.mubisysOsId
            ? await buscarOSPorId(ordem.mubisysOsId)
            : await buscarOSPorNumero(ordem.osNumero);
          if (!os) {
            falhas++;
            continue;
          }
          const resultado = await sincronizarOrdemPcp(os, syncStatus.implantadoEm, nomeUsuario);
          if (resultado.ordem) atualizadas++;
          else falhas++;
        } catch (error) {
          falhas++;
          console.error("[PCP] Falha ao reclassificar uma OS ativa:", safeErrorType(error));
        }
      }
      return {
        atualizadas,
        falhas,
        proximoId: lote.at(-1)?.id ?? input.aposId,
        concluido: lote.length < 6,
      };
    }),

  resolverLinkMubiSys: protectedProcedure
    .input(z.object({ ordemId: z.number().int().positive() }).strict())
    .mutation(async ({ input }) => {
      const ordem = await getOrdemProducaoById(input.ordemId);
      if (!ordem) throw new Error("O.S. não encontrada no PCP.");
      const os = ordem.mubisysOsId
        ? await buscarOSPorId(ordem.mubisysOsId)
        : await buscarOSPorNumero(ordem.osNumero);
      if (!os) throw new Error("Não foi possível localizar essa O.S. no MubiSys.");
      return { url: urlOrdemServicoMubiSys(os.id) };
    }),

  editarOrdem: protectedProcedure
    .input(z.object({
      ordemId: z.number().int().positive(),
      dataPrazo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      setores: z.array(z.object({
        setorNome: z.string().min(1).max(128),
        ativo: z.boolean(),
        status: z.enum(["nao_iniciado", "em_andamento", "concluido", "atrasado", "bloqueado"]),
        colaboradorId: z.string().min(1).max(128).nullable().optional(),
      }).strict()).max(20),
    }).strict())
    .mutation(async ({ input, ctx }) => {
      const colaboradoresAtivos = new Map(
        (await listarColaboradoresAtivosPcp()).map(colaborador => [colaborador.id, colaborador.nome])
      );
      const setores = input.setores.map(setor => {
        if (setor.colaboradorId === undefined) return setor;
        if (setor.colaboradorId === null) return { ...setor, colaboradorNome: null };
        const nome = colaboradoresAtivos.get(setor.colaboradorId);
        if (!nome) {
          throw new Error("Selecione um colaborador ativo cadastrado na Precificação.");
        }
        return {
          ...setor,
          colaboradorNome: nome,
        };
      });
      await editarOrdemPcp(input.ordemId, input.dataPrazo, setores, {
        id: ctx.user.id,
        nome: ctx.user.name ?? ctx.user.email ?? "Usuário",
      });
      return { success: true };
    }),

  liberarParaProducao: protectedProcedure
    .use(requireRole("admin", "master", "gestor"))
    .input(z.object({ ordemId: z.number().int().positive() }).strict())
    .mutation(async ({ input, ctx }) => {
      await liberarOrdemPcp(input.ordemId, {
        id: ctx.user.id,
        nome: ctx.user.name ?? ctx.user.email ?? "Supervisor",
      });
      return { success: true };
    }),

  listarCapacidades: protectedProcedure.query(async () => listarCapacidadesPcp()),

  atualizarCapacidade: protectedProcedure
    .input(z.object({ setorNome: z.string().min(1).max(128), capacidadeDia: z.number().finite().min(0).max(1_000_000) }).strict())
    .mutation(async ({ input, ctx }) => salvarCapacidadePcp(
      input.setorNome,
      input.capacidadeDia,
      ctx.user.name ?? ctx.user.email ?? ctx.user.id,
    )),

  atualizarColaboradorPadrao: protectedProcedure
    .use(requireRole("admin", "master", "gestor"))
    .input(z.object({
      setorNome: z.string().min(1).max(128),
      colaboradorId: z.string().min(1).max(128).nullable(),
    }).strict())
    .mutation(async ({ input, ctx }) => {
      const colaboradoresAtivos = new Map(
        (await listarColaboradoresAtivosPcp()).map(colaborador => [colaborador.id, colaborador.nome])
      );
      const nome = input.colaboradorId === null
        ? null
        : colaboradoresAtivos.get(input.colaboradorId);
      if (input.colaboradorId !== null && !nome) {
        throw new Error("Selecione um colaborador ativo cadastrado na Precificação.");
      }
      return salvarColaboradorPadraoPcp(
        input.setorNome,
        input.colaboradorId && nome ? { id: input.colaboradorId, nome } : null,
        ctx.user.name ?? ctx.user.email ?? ctx.user.id,
      );
    }),

  atualizarCarga: protectedProcedure
    .input(z.object({ setorId: z.number().int().positive(), carga: z.number().finite().min(0).max(1_000_000) }).strict())
    .mutation(async ({ input, ctx }) => salvarCargaManualPcp(input.setorId, input.carga, {
      id: ctx.user.id,
      nome: ctx.user.name ?? ctx.user.email ?? "Usuário",
    })),

  reagendarSetor: protectedProcedure
    .input(z.object({ setorId: z.number().int().positive(), dataInicio: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).strict())
    .mutation(async ({ input, ctx }) => reagendarSetorPcp(input.setorId, input.dataInicio, {
      id: ctx.user.id,
      nome: ctx.user.name ?? ctx.user.email ?? "Usuário",
    })),

  sincronizacaoStatus: protectedProcedure.query(async () => obterStatusSincronizacaoPcp()),

  marcarDespachado: adminProcedure
    .input(z.object({ ordemId: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      try {
        const ordem = await marcarOrdemComoDespachada(input.ordemId, {
          id: ctx.user.id,
          nome: ctx.user.name ?? ctx.user.email ?? "Admin",
        });
        return { success: true, ordem };
      } catch (error) {
        console.error("[PCP] Erro ao confirmar despacho:", safeErrorType(error));
        throw error;
      }
    }),

  concluirOrdem: protectedProcedure
    .use(requireRole("admin", "master", "gestor"))
    .input(z.object({ ordemId: z.number().int().positive() }).strict())
    .mutation(async ({ input, ctx }) => {
      try {
        const resultado = await concluirOrdemManualPcp(input.ordemId, {
          id: ctx.user.id,
          nome: ctx.user.name ?? ctx.user.email ?? "Usuário",
        });
        return { success: true, ...resultado };
      } catch (error) {
        console.error("[PCP] Erro ao concluir O.S. manualmente:", safeErrorType(error));
        throw error;
      }
    }),

  // Obter detalhes de uma ordem
  getById: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      return getOrdemProducaoById(input.id);
    }),

  // Listar motivos de atraso
  listarMotivos: protectedProcedure.query(async () => {
    return listarMotivosAtraso();
  }),

  // Verificar atrasos de uma ordem
  verificarAtrasos: protectedProcedure
    .input(z.object({ ordemId: z.number() }))
    .mutation(async ({ input }) => {
      try {
        await verificarAtrasos(input.ordemId);
        return { success: true };
      } catch (error) {
        console.error("[PCP] Erro ao verificar atrasos:", safeErrorType(error));
        throw error;
      }
    }),

  // Deletar ordem de producao
  deletar: protectedProcedure
    .input(z.object({ ordemId: z.number() }))
    .mutation(async ({ input }) => {
      try {
        const sucesso = await deletarOrdemProducao(input.ordemId);
        if (!sucesso) {
          throw new Error("Falha ao deletar ordem de producao");
        }
        return { success: true, message: "Ordem deletada com sucesso" };
      } catch (error) {
        console.error("[PCP] Erro ao deletar ordem:", safeErrorType(error));
        throw error;
      }
    }),

  // ─── Endpoints MubiSys ────────────────────────────────────────────────────

  // Verificar conexão com o MubiSys
  verificarConexaoMubiSys: publicProcedure.query(async () => {
    return verificarConexaoMubiSys();
  }),

  // Listar OSs do MubiSys com filtros
  listarOSMubiSys: protectedProcedure
    .input(z.object({
      status: z.enum(["TODOS", "PENDENTE", "PRODUCAO", "CANCELADO", "CONCLUIDO", "PAUSADO", "ENTREGUE"]).default("TODOS"),
      filtrodata: z.enum(["CADASTRO", "PREV_ENTREGA", "APROVACAO", "ENTREGA", "FATURAMENTO", "CANCELAMENTO"]).default("CADASTRO"),
      datainicial: z.string(),
      datafinal: z.string(),
    }))
    .query(async ({ input }) => {
      const resultado = await listarOSMubiSys(input);
      return {
        ...resultado,
        // NF emitida significa que o pedido saiu da fila de produção e está pronto para despacho.
        itens: resultado.itens.filter((os) => !temDataFaturamento(os.data_faturamento)),
      };
    }),

  // Buscar OS específica do MubiSys por ID interno
  atualizarPrazosMubiSys: protectedProcedure
    .input(z.object({
      aposId: z.number().int().nonnegative().default(0),
      somenteSemPrazo: z.boolean().default(false),
    }).strict())
    .mutation(async ({ input }) => {
      const ordens = input.somenteSemPrazo
        ? (await listarOrdensProducao())
          .filter(ordem => ordem.id > input.aposId && !ordem.dataEntregaMubiSys)
          .sort((a, b) => a.id - b.id)
          .slice(0, 6)
        : await listarOrdensAtivasParaReclassificar(input.aposId, 6);
      let atualizadas = 0;
      let falhas = 0;
      for (const [indice, ordem] of ordens.entries()) {
        if (indice > 0) await new Promise(resolve => setTimeout(resolve, 2_300));
        try {
          const os = ordem.mubisysOsId
            ? await buscarOSPorId(ordem.mubisysOsId)
            : await buscarOSPorNumero(ordem.osNumero);
          if (!os) {
            falhas++;
            continue;
          }
          await atualizarDataEntregaMubiSysPcp(ordem.id, os.data_entrega);
          atualizadas++;
        } catch (error) {
          falhas++;
          console.error("[PCP] Falha ao atualizar prazo MubiSys da O.S.", safeErrorType(error));
        }
      }
      return {
        atualizadas,
        falhas,
        proximoId: ordens.at(-1)?.id ?? input.aposId,
        concluido: ordens.length < 6,
      };
    }),

  listarDespachadas: protectedProcedure
    .input(z.object({
      dataInicial: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      dataFinal: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }).strict())
    .query(async ({ input }) => {
      const dataInicial = new Date(`${input.dataInicial}T00:00:00.000Z`);
      const dataFinal = new Date(`${input.dataFinal}T23:59:59.999Z`);
      if (
        !Number.isFinite(dataInicial.getTime()) ||
        !Number.isFinite(dataFinal.getTime()) ||
        dataInicial.toISOString().slice(0, 10) !== input.dataInicial ||
        dataFinal.toISOString().slice(0, 10) !== input.dataFinal ||
        dataInicial > dataFinal ||
        dataFinal.getTime() - dataInicial.getTime() > 366 * 86_400_000
      ) {
        throw new Error("Informe um período válido de até 366 dias.");
      }
      return listarOrdensDespachadas(dataInicial, dataFinal);
    }),

  buscarOSMubiSysPorId: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      return buscarOSPorId(input.id);
    }),

  // Importar OS do MubiSys para o PCP (cria ordem de produção)
  importarOSMubiSys: protectedProcedure
    .input(z.object({
      osId: z.number(),        // ID interno MubiSys
      osNumero: z.string(),    // número sequencial da OS
      clienteNome: z.string(),
      descricaoPedido: z.string().optional(),
      dataEntrada: z.date().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      try {
        // Verificar se já existe
        const existente = await getOrdemProducaoPorOS(input.osNumero);
        if (existente) return { success: true, ordem: existente, setoresConfig: {} };

        // Buscar dados completos no MubiSys
        const osMubisys = await buscarOSPorId(input.osId);
        if (!osMubisys) {
          throw new Error("O.S. não foi encontrada no MubiSys.");
        }
        if (temDataFaturamento(osMubisys.data_faturamento)) {
          throw new Error("Esta O.S. já possui NF emitida e não pode ser incluída como nova ordem de produção.");
        }

        const syncStatus = await obterStatusSincronizacaoPcp();
        const resultado = await sincronizarOrdemPcp(
          osMubisys,
          syncStatus.implantadoEm,
          ctx.user.name ?? ctx.user.email ?? "sistema",
        );
        if (!resultado.ordem) throw new Error("OS cancelada ou indisponÃ­vel para o PCP");
        await verificarAtrasos(resultado.ordem.id);
        return { success: true, ordem: resultado.ordem, setoresConfig: {} };

      } catch (error) {
        console.error("[PCP] Erro ao importar OS:", safeErrorType(error));
        throw error;
      }
    }),
});
