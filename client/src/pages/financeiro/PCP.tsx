import { useState, useEffect, useMemo, useRef } from "react";
import { trpc, type RouterOutputs } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertCircle, Plus, RefreshCw, Zap, Download, CheckCircle2,
  Clock, Factory, Wifi, WifiOff, Search, Calendar, User, Package,
  ArrowRight, Loader2, ExternalLink, Pencil, LayoutGrid, ListChecks, BarChart3, Star,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import PCPCalendario from "./PCPCalendario";
import PCPEditarOrdemDialog from "./PCPEditarOrdemDialog";
import PCPLinkMubiSys from "@/components/PCPLinkMubiSys";
import {
  PCPCalendarioComparativo,
  PCPGestorAtrasosView,
  PCPOperadorView,
} from "./PCPAcompanhamentoTabs";
import {
  PCP_ALL_STAGE_KEYS,
  formatarDataPcp,
  toDateKey,
  type PCPStageKey,
  type PCPStatusSetor,
} from "./pcp-acompanhamento-model";

// ─── Tipos ───────────────────────────────────────────────────────────────────

type OrdemProducao = RouterOutputs["pcp"]["listar"][number];
type TemposPrecificacaoPcp = RouterOutputs["pcp"]["listarTemposPrecificacao"];

type SimulacaoEtapaPcp = {
  setorNome: string;
  carga: number | null;
  unidade: string;
  minutosPessoa: number | null;
  minutosRelogio: number | null;
  diasUteis: number | null;
  pendencia: string | null;
  dependencias: string[];
};

function unidadeComparavel(unidade: string): string {
  const normalizada = unidade.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();
  const compacta = normalizada.replace(/\s+/g, "");
  if (["m2", "m²", "metroquadrado", "metrosquadrados"].includes(compacta)) return "area";
  if (["m", "metro", "metros", "metrolinear", "metroslineares", "perimetro"].includes(compacta)) return "comprimento";
  if (["os", "ordem", "pedido", "projeto"].includes(compacta)) return "ordem";
  if (["un", "unid", "unidade", "unidades", "objeto", "objetos", "peca", "pecas"].includes(compacta)) return "unidade";
  if (["caixa", "caixas"].includes(compacta)) return "caixa";
  return compacta;
}

function calcularSimulacaoOrdem(
  ordem: OrdemProducao,
  processosPcp: RouterOutputs["pcp"]["listarProcessos"],
  precificacao: TemposPrecificacaoPcp | undefined,
) {
  const processosPrecificacao = new Map<string, TemposPrecificacaoPcp["centros"][number]["processos"][number]>();
  for (const centro of precificacao?.centros ?? []) {
    for (const processo of centro.processos) {
      processosPrecificacao.set(JSON.stringify([centro.nome, processo.nome]), processo);
    }
  }
  const etapas = ordem.setores.filter(setor => setor.ativo).slice().sort((a, b) => a.sequencia - b.sequencia).map((setor): SimulacaoEtapaPcp => {
    const processoPcp = processosPcp.find(processo => processo.chave === setor.setorNome || processo.nome === setor.setorNome);
    const processoPrecificacao = processoPcp?.precificacaoCentro && processoPcp.precificacaoProcesso
      ? processosPrecificacao.get(JSON.stringify([processoPcp.precificacaoCentro, processoPcp.precificacaoProcesso]))
      : undefined;
    const cargaLida = Number(setor.cargaPrevista);
    const carga = setor.cargaFonte !== "pendente" && Number.isFinite(cargaLida) && cargaLida > 0 ? cargaLida : null;
    const unidade = setor.cargaUnidade || "un";
    let pendencia: string | null = null;
    if (!processoPcp?.precificacaoCentro || !processoPcp.precificacaoProcesso) {
      pendencia = "Sem vínculo com a Precificação";
    } else if (!processoPrecificacao) {
      pendencia = "Processo não disponível na Precificação";
    } else if (!carga) {
      pendencia = "Carga da etapa pendente";
    } else if (unidadeComparavel(unidade) !== unidadeComparavel(processoPrecificacao.unidade)) {
      pendencia = `Unidades diferentes: ${unidade} e ${processoPrecificacao.unidade}`;
    } else if (processoPrecificacao.statusTempo !== "calculado" || processoPrecificacao.minutosPessoaPorUnidade === null) {
      pendencia = processoPrecificacao.statusTempo === "rateio_pendente"
        ? "Rateio de capacidade pendente na Precificação"
        : processoPrecificacao.statusTempo === "volume_pendente"
          ? "Volume de referência pendente na Precificação"
          : "Equipe ou jornada pendente na Precificação";
    }
    const minutosPessoa = processoPrecificacao && !pendencia && processoPrecificacao.minutosPessoaPorUnidade !== null && carga !== null
      ? processoPrecificacao.minutosPessoaPorUnidade * carga
      : null;
    const fteDisponivel = processoPrecificacao?.capacidadeEquipeFte !== null && processoPrecificacao?.capacidadeEquipeFte !== undefined
      && processoPrecificacao.dedicacaoPercentual !== null && processoPrecificacao.dedicacaoPercentual !== undefined
      ? processoPrecificacao.capacidadeEquipeFte * processoPrecificacao.dedicacaoPercentual / 100
      : null;
    const minutosRelogio = minutosPessoa !== null && fteDisponivel !== null && fteDisponivel > 0
      ? minutosPessoa / fteDisponivel
      : null;
    const horasLiquidasPorDia = precificacao?.horasLiquidasPorDia ?? null;
    const diasUteis = minutosRelogio !== null && horasLiquidasPorDia !== null && horasLiquidasPorDia > 0
      ? minutosRelogio / (horasLiquidasPorDia * 60)
      : null;
    if (!pendencia && (!processoPrecificacao?.capacidadeEquipeFte || processoPrecificacao.capacidadeEquipeFte <= 0)) {
      pendencia = "Capacidade da equipe pendente na Precificação";
    } else if (!pendencia && diasUteis === null) {
      pendencia = "Jornada líquida diária pendente na Precificação";
    }
    let dependencias: string[] = [];
    if (setor.dependeDe) {
      try {
        const parsed: unknown = JSON.parse(setor.dependeDe);
        if (Array.isArray(parsed)) dependencias = parsed.filter((item): item is string => typeof item === "string");
      } catch {
        dependencias = [];
      }
    }
    return { setorNome: setor.setorNome, carga, unidade, minutosPessoa, minutosRelogio, diasUteis, pendencia, dependencias };
  });
  const minutosPessoaConhecidos = etapas.reduce((sum, etapa) => sum + (etapa.minutosPessoa ?? 0), 0);
  const etapasPendentes = etapas.filter(etapa => etapa.pendencia !== null).length;
  const fimPorEtapa = new Map<string, number>();
  const etapasResolvidas = new Set<string>();
  for (const etapa of etapas) {
    if (etapa.diasUteis === null || etapa.pendencia) continue;
    const dependenciasAtivas = etapa.dependencias.filter(nome => etapas.some(candidata => candidata.setorNome === nome));
    if (dependenciasAtivas.some(nome => !etapasResolvidas.has(nome))) continue;
    const inicio = Math.max(0, ...dependenciasAtivas.map(nome => fimPorEtapa.get(nome) ?? 0));
    fimPorEtapa.set(etapa.setorNome, inicio + etapa.diasUteis);
    etapasResolvidas.add(etapa.setorNome);
  }
  const caminhoCriticoDias = etapas.length > 0 && etapasPendentes === 0 && etapasResolvidas.size === etapas.length
    ? Math.max(...fimPorEtapa.values())
    : null;
  return { etapas, minutosPessoaConhecidos, etapasPendentes, caminhoCriticoDias };
}

function formatarDuracao(minutos: number): string {
  if (minutos < 60) return `${minutos.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} min`;
  return `${(minutos / 60).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} h`;
}

const STATUS_COLORS: Record<string, string> = {
  nao_iniciado: "bg-gray-100 text-gray-700",
  em_andamento: "bg-blue-100 text-blue-800",
  concluido: "bg-green-100 text-green-800",
  atrasado: "bg-red-100 text-red-800",
  bloqueado: "bg-orange-100 text-orange-800",
};

const STATUS_LABELS: Record<string, string> = {
  nao_iniciado: "Não Iniciado",
  em_andamento: "Em Andamento",
  concluido: "Concluído",
  atrasado: "Atrasado",
  bloqueado: "Bloqueado",
};

const MUBISYS_STATUS_COLORS: Record<string, string> = {
  "Pendente": "bg-yellow-100 text-yellow-800",
  "Em produção": "bg-blue-100 text-blue-800",
  "Concluído": "bg-green-100 text-green-800",
  "Cancelado": "bg-red-100 text-red-800",
  "Pausado": "bg-orange-100 text-orange-800",
  "Entregue": "bg-purple-100 text-purple-800",
};

function nomeSetor(setorNome: string) {
  const rotulos: Record<string, string> = {
    expedicao: "Despacho",
    corte_router: "Corte Router",
    corte_laser_co2: "Corte CO₂",
    corte_laser: "Laser Fibra",
    dobra_perfil: "Dobra de perfil",
    impressao_3d: "Impressão 3D",
  };
  return rotulos[setorNome] ?? setorNome.replace(/_/g, " ");
}

// ─── Componente Principal ────────────────────────────────────────────────────

export default function PCPPage() {
  const { user } = useAuth();
  const podeDespachar = user?.role === "admin" || user?.role === "master";
  const podeLiberarPcp = user?.role === "admin" || user?.role === "master" || user?.role === "gestor";
  const [activeTab, setActiveTab] = useState("producao");
  const [osNumero, setOsNumero] = useState("");
  const [dialogNovoProcesso, setDialogNovoProcesso] = useState(false);
  const [novoProcessoNome, setNovoProcessoNome] = useState("");
  const [ordens, setOrdens] = useState<OrdemProducao[]>([]);
  const [selectedOrdem, setSelectedOrdem] = useState<OrdemProducao | null>(null);
  const [ordemEditada, setOrdemEditada] = useState<OrdemProducao | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [importandoId, setImportandoId] = useState<number | null>(null);
  const [atualizandoPrazosMubiSys, setAtualizandoPrazosMubiSys] = useState(false);
  const [falhaAtualizacaoPrazosMubiSys, setFalhaAtualizacaoPrazosMubiSys] = useState(false);
  const [buscaMubiSys, setBuscaMubiSys] = useState("");
  const prazosAutomaticamenteVerificadosRef = useRef(new Set<number>());
  const atualizacaoPrazosMubiSysEmAndamentoRef = useRef(false);

  // Filtros MubiSys
  const [statusFiltro, setStatusFiltro] = useState<string>("PRODUCAO");
  const [dataInicial, setDataInicial] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() - 1);
    return d.toISOString().split("T")[0];
  });
  const [dataFinal, setDataFinal] = useState(() => new Date().toISOString().split("T")[0]);

  // ─── Queries ──────────────────────────────────────────────────────────────

  const listarOrdensQuery = trpc.pcp.listar.useQuery({}, { refetchInterval: 60_000 });
  const sincronizacaoQuery = trpc.pcp.sincronizacaoStatus.useQuery(undefined, { refetchInterval: 60_000 });
  const falhaSincronizacao = sincronizacaoQuery.data?.ultimaFalha;
  const ultimaExecucaoSincronizacao = sincronizacaoQuery.data?.ultimaExecucaoEm;
  const ordensParaCalendarios = useMemo(
    () => ordens.filter(ordem => ordem.statusLiberacaoPcp === "liberada"),
    [ordens],
  );
  const aguardandoLiberacaoPcp = ordens.filter(ordem => ordem.statusLiberacaoPcp === "aguardando_revisao").length;

  const osMubiSysQuery = trpc.pcp.listarOSMubiSys.useQuery(
    {
      status: statusFiltro as any,
      filtrodata: "CADASTRO",
      datainicial: dataInicial,
      datafinal: dataFinal,
    },
    {
      enabled: activeTab === "mubisys",
      refetchOnWindowFocus: false,
      staleTime: 30_000,
      retry: false,
    }
  );
  const processosPrecificacaoQuery = trpc.pcp.listarTemposPrecificacao.useQuery(
    undefined,
    {
      enabled: activeTab === "processos" || activeTab === "producao",
      refetchInterval: activeTab === "processos" || activeTab === "producao" ? 60_000 : false,
      refetchOnWindowFocus: false,
    },
  );
  const capacidadesProcessosQuery = trpc.pcp.listarCapacidades.useQuery(undefined, {
    enabled: activeTab === "processos",
    refetchOnWindowFocus: false,
  });
  const colaboradoresPcpQuery = trpc.precificacao.listarColaboradores.useQuery(undefined, {
    enabled: activeTab === "processos",
    refetchOnWindowFocus: false,
  });
  const processosPcpQuery = trpc.pcp.listarProcessos.useQuery(
    undefined,
    { enabled: activeTab === "processos" || activeTab === "producao" },
  );
  const [colaboradorPadraoRascunhos, setColaboradorPadraoRascunhos] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!capacidadesProcessosQuery.data) return;
    setColaboradorPadraoRascunhos(Object.fromEntries(
      capacidadesProcessosQuery.data.map(item => [item.setorNome, item.colaboradorPadraoId ?? ""])
    ));
  }, [capacidadesProcessosQuery.data]);
  const erroLimiteMubiSys = osMubiSysQuery.error?.message.includes("429") ?? false;
  const quantidadeProcessosPrecificacao = processosPrecificacaoQuery.data?.centros.reduce(
    (total, centro) => total + centro.processos.length,
    0,
  ) ?? 0;
  const capacidadePorProcesso = new Map(
    (capacidadesProcessosQuery.data ?? []).map(item => [item.setorNome, item])
  );
  const colaboradorAtivoPorId = new Map(
    (colaboradoresPcpQuery.data ?? []).map(item => [item.id, item.nome])
  );
  const opcoesProcessosPrecificacao = processosPrecificacaoQuery.data?.centros.flatMap((centro) =>
    centro.processos.map((processo) => ({
      centro: centro.nome,
      processo: processo.nome,
      value: JSON.stringify([centro.nome, processo.nome]),
    })),
  ) ?? [];

  // ─── Mutations ────────────────────────────────────────────────────────────

  const criarOrdemMutation = trpc.pcp.criarOrdemPorOS.useMutation();
  const importarOSMutation = trpc.pcp.importarOSMubiSys.useMutation();
  const verificarAtrasosM = trpc.pcp.verificarAtrasos.useMutation();
  const inicializarMutation = trpc.pcp.inicializar.useMutation();
  const marcarDespachadoMutation = trpc.pcp.marcarDespachado.useMutation({
    onSuccess: async ({ ordem }) => {
      const resultadoEntrega = ordem.dataEntregaMubiSys
        ? ordem.diasUteisAtrasoEntrega === null || ordem.diasUteisAtrasoEntrega === undefined
          ? `Prazo MubiSys: ${formatarDataPcp(ordem.dataEntregaMubiSys)}.`
          : ordem.diasUteisAtrasoEntrega > 0
            ? `Concluída ${ordem.diasUteisAtrasoEntrega} dia${ordem.diasUteisAtrasoEntrega === 1 ? "" : "s"} útil${ordem.diasUteisAtrasoEntrega === 1 ? "" : "eis"} após o prazo MubiSys (${formatarDataPcp(ordem.dataEntregaMubiSys)}).`
            : `Concluída dentro do prazo MubiSys (${formatarDataPcp(ordem.dataEntregaMubiSys)}).`
        : "Esta O.S. está sem data de entrega no MubiSys; o resultado de prazo não foi calculado.";
      toast.success(`Despacho confirmado. ${resultadoEntrega}`);
      setSelectedOrdem(null);
      await listarOrdensQuery.refetch();
    },
    onError: (error) => toast.error(error.message || "Não foi possível confirmar o despacho"),
  });
  const liberarParaProducaoMutation = trpc.pcp.liberarParaProducao.useMutation({
    onSuccess: async () => {
      toast.success("O.S. liberada para produção e adicionada aos calendários.");
      await listarOrdensQuery.refetch();
    },
    onError: error => toast.error(error.message || "Não foi possível liberar esta O.S."),
  });
  const reclassificarMutation = trpc.pcp.reclassificarOrdem.useMutation({
    onSuccess: async () => {
      toast.success("Classificação atualizada a partir do MubiSys e das composições do CPQ.");
      await listarOrdensQuery.refetch();
    },
    onError: (error) => toast.error(error.message),
  });
  const reclassificarAtivasMutation = trpc.pcp.reclassificarAtivas.useMutation();
  const utils = trpc.useUtils();
  const salvarColaboradorPadraoMutation = trpc.pcp.atualizarColaboradorPadrao.useMutation({
    onSuccess: async (_resultado, input) => {
      toast.success(input.colaboradorId ? "Colaborador padrão salvo para o processo." : "Colaborador padrão removido.");
      await utils.pcp.listarCapacidades.invalidate();
    },
    onError: error => toast.error(error.message),
  });
  const criarProcessoPcpMutation = trpc.pcp.criarProcesso.useMutation({
    onSuccess: async () => {
      toast.success("Processo cadastrado no PCP.");
      setNovoProcessoNome("");
      setDialogNovoProcesso(false);
      await utils.pcp.listarProcessos.invalidate();
    },
    onError: (error) => toast.error(error.message || "Não foi possível cadastrar o processo."),
  });
  const salvarVinculoProcessoMutation = trpc.pcp.salvarVinculoProcesso.useMutation({
    onSuccess: async () => {
      toast.success("Vínculo com a Precificação salvo.");
      await utils.pcp.listarProcessos.invalidate();
    },
    onError: (error) => toast.error(error.message || "Não foi possível salvar os vínculos."),
  });
  const atualizarPrazosMubiSysMutation = trpc.pcp.atualizarPrazosMubiSys.useMutation();
  const salvarStatusEtapaMutation = trpc.pcp.editarOrdem.useMutation({
    onSuccess: async () => {
      toast.success("Etapa atualizada. O quadro recalculou dependências e previsões.");
      await utils.pcp.listar.invalidate();
    },
    onError: (error) => toast.error(error.message || "Não foi possível atualizar a etapa."),
  });

  const atualizarStatusEtapa = async (
    ordem: OrdemProducao,
    setorNome: PCPStageKey,
    status: PCPStatusSetor
  ) => {
    if (setorNome === "expedicao") {
      if (!podeDespachar || !ordem.dataFaturamento) {
        toast.error(
          ordem.dataFaturamento
            ? "Somente admin pode confirmar o despacho."
            : "A expedição só pode ser concluída após a emissão da NF."
        );
        return;
      }
      await marcarDespachadoMutation.mutateAsync({ ordemId: ordem.id });
      return;
    }

    const setores = PCP_ALL_STAGE_KEYS.map((nome) => {
      const existente = ordem.setores.find((setor) => setor.setorNome === nome);
      return {
        setorNome: nome,
        ativo: existente?.ativo ?? (nome === "projeto" || nome === "expedicao"),
        status: (nome === setorNome ? status : (existente?.status ?? "nao_iniciado")) as PCPStatusSetor,
      };
    });
    await salvarStatusEtapaMutation.mutateAsync({
      ordemId: ordem.id,
      dataPrazo: toDateKey(ordem.dataPrazo),
      setores,
    });
  };

  useEffect(() => {
    inicializarMutation.mutate(undefined);
  }, []);

  useEffect(() => {
    if (listarOrdensQuery.data) {
      setOrdens(listarOrdensQuery.data as any);
    }
  }, [listarOrdensQuery.data]);

  // ─── Handlers ─────────────────────────────────────────────────────────────

  const handleCriarOrdem = async () => {
    if (!osNumero.trim()) {
      toast.error("Informe o número da OS");
      return;
    }
    try {
      await criarOrdemMutation.mutateAsync({ osNumero: osNumero.trim() });
      toast.success(`Ordem criada para OS ${osNumero}`);
      setOsNumero("");
      setIsDialogOpen(false);
      listarOrdensQuery.refetch();
    } catch (error: any) {
      toast.error(error.message || "Erro ao criar ordem");
    }
  };

  const handleImportarOS = async (os: any) => {
    setImportandoId(os.id);
    try {
      await importarOSMutation.mutateAsync({
        osId: os.id,
        osNumero: String(os.sequencial_ordem),
        clienteNome: os.cliente,
        descricaoPedido: os.nome_trabalho,
      });
      toast.success(`OS ${os.sequencial_ordem} importada para o PCP!`);
      listarOrdensQuery.refetch();
      setActiveTab("producao");
    } catch (error: any) {
      toast.error(error.message || "Erro ao importar OS");
    } finally {
      setImportandoId(null);
    }
  };

  const handleVerificarAtrasos = async (ordemId: number) => {
    try {
      await verificarAtrasosM.mutateAsync({ ordemId });
      toast.success("Atrasos verificados");
      listarOrdensQuery.refetch();
    } catch {
      toast.error("Erro ao verificar atrasos");
    }
  };

  const handleReclassificarAtivas = async () => {
    let cursor = 0;
    let atualizadas = 0;
    let falhas = 0;
    try {
      while (true) {
        const lote = await reclassificarAtivasMutation.mutateAsync({ aposId: cursor });
        atualizadas += lote.atualizadas;
        falhas += lote.falhas;
        if (lote.concluido || lote.proximoId <= cursor) break;
        cursor = lote.proximoId;
      }
      await listarOrdensQuery.refetch();
      toast.success(`Reclassificação concluída: ${atualizadas} O.S. atualizadas${falhas ? `, ${falhas} com falha` : ""}.`);
    } catch (error: any) {
      toast.error(error.message || "Não foi possível reclassificar as O.S. ativas.");
      await listarOrdensQuery.refetch();
    }
  };

  const handleAtualizarPrazosMubiSys = async (somenteSemPrazo = false, notificar = true) => {
    if (atualizacaoPrazosMubiSysEmAndamentoRef.current) return;
    atualizacaoPrazosMubiSysEmAndamentoRef.current = true;
    setAtualizandoPrazosMubiSys(true);
    setFalhaAtualizacaoPrazosMubiSys(false);
    let cursor = 0;
    let atualizadas = 0;
    let falhas = 0;
    try {
      while (true) {
        const lote = await atualizarPrazosMubiSysMutation.mutateAsync({ aposId: cursor, somenteSemPrazo });
        atualizadas += lote.atualizadas;
        falhas += lote.falhas;
        if (lote.concluido || lote.proximoId <= cursor) break;
        cursor = lote.proximoId;
      }
      await utils.pcp.listar.invalidate();
      setFalhaAtualizacaoPrazosMubiSys(falhas > 0);
      if (notificar) {
        toast.success(
          `Prazos MubiSys atualizados: ${atualizadas} O.S.${falhas ? `; ${falhas} sem atualização` : ""}.`
        );
      }
    } catch (error: any) {
      setFalhaAtualizacaoPrazosMubiSys(true);
      if (notificar) toast.error(error.message || "Não foi possível atualizar os prazos do MubiSys.");
    } finally {
      atualizacaoPrazosMubiSysEmAndamentoRef.current = false;
      setAtualizandoPrazosMubiSys(false);
    }
  };

  useEffect(() => {
    const semPrazo = (listarOrdensQuery.data ?? []).filter(ordem => !ordem.dataEntregaMubiSys);
    const novas = semPrazo.filter(ordem => !prazosAutomaticamenteVerificadosRef.current.has(ordem.id));
    if (novas.length === 0 || atualizacaoPrazosMubiSysEmAndamentoRef.current) return;

    for (const ordem of novas) prazosAutomaticamenteVerificadosRef.current.add(ordem.id);
    void handleAtualizarPrazosMubiSys(true, false);
  }, [listarOrdensQuery.data]);

  // ─── Dados filtrados ───────────────────────────────────────────────────────

  const osImportadas = useMemo(() => new Set(ordens.map((o) => o.osNumero)), [ordens]);

  const osFiltradas = useMemo(() => {
    const lista = osMubiSysQuery.data?.itens ?? [];
    if (!buscaMubiSys.trim()) return lista;
    const q = buscaMubiSys.toLowerCase();
    return lista.filter(
      (os: any) =>
        String(os.sequencial_ordem).includes(q) ||
        os.cliente?.toLowerCase().includes(q) ||
        os.nome_trabalho?.toLowerCase().includes(q)
    );
  }, [osMubiSysQuery.data, buscaMubiSys]);

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="w-full max-w-7xl mx-auto p-4 md:p-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">PCP — Controle de Produção</h1>
          <p className="text-gray-600 mt-1">Monitore o fluxo produtivo em tempo real</p>
        </div>
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            onClick={async () => {
              try {
                const { exportarResumoPcpPdf } = await import("@/lib/pcpResumoPdf");
                exportarResumoPcpPdf(ordens);
                toast.success("Resumo do PCP exportado em PDF A4 de uma página.");
              } catch {
                toast.error("Não foi possível gerar o PDF do PCP.");
              }
            }}
            disabled={listarOrdensQuery.isLoading}
            className="gap-2"
            title="Baixar resumo executivo em PDF A4 retrato"
          >
            <Download size={16} />
            Exportar PDF A4
          </Button>
          {/* O status vem da própria consulta de O.S. para evitar uma chamada de health check concorrente. */}
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg border text-sm">
            {activeTab !== "mubisys" ? (
              <>
                <Wifi size={14} className="text-gray-400" />
                <span className="text-gray-600 font-medium">MubiSys sob demanda</span>
              </>
            ) : osMubiSysQuery.isLoading ? (
              <Loader2 size={14} className="animate-spin text-gray-400" />
            ) : osMubiSysQuery.isSuccess ? (
              <>
                <Wifi size={14} className="text-green-500" />
                <span className="text-green-700 font-medium">MubiSys conectado</span>
              </>
            ) : erroLimiteMubiSys ? (
              <>
                <WifiOff size={14} className="text-amber-500" />
                <span className="text-amber-700 font-medium">Limite temporário do MubiSys</span>
              </>
            ) : (
              <>
                <WifiOff size={14} className="text-red-500" />
                <span className="text-red-700 font-medium">MubiSys indisponível</span>
              </>
            )}
          </div>
          <Button onClick={() => setIsDialogOpen(true)} className="gap-2">
            <Plus size={18} />
            Nova Ordem
          </Button>
        </div>
      </div>

      <Card className="mb-5 flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
        <div className="flex items-center gap-2">
          {falhaSincronizacao ? (
            <WifiOff size={16} className="text-red-600" />
          ) : (
            <RefreshCw size={16} className="text-green-600" />
          )}
          <span className="font-medium">Sincronização automática MubiSys: a cada 5 minutos</span>
        </div>
        <span className="text-gray-600">
          {falhaSincronizacao
            ? `Último ciclo incompleto (${falhaSincronizacao}); nova tentativa em até 5 minutos.`
            : sincronizacaoQuery.data?.backfillConcluidoEm
              ? "Carga histórica concluída."
              : sincronizacaoQuery.data
                ? `Importando histórico desde ${new Date(sincronizacaoQuery.data.proximaDataBackfill).toLocaleDateString("pt-BR")}.`
                : "Aguardando a primeira execução."}
          {ultimaExecucaoSincronizacao && (
            <span className="mt-1 block text-xs text-gray-500">
              Última tentativa: {new Date(ultimaExecucaoSincronizacao).toLocaleString("pt-BR")}
            </span>
          )}
        </span>
      </Card>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="mb-6 h-auto flex-wrap justify-start gap-1">
          <TabsTrigger value="producao" className="gap-2">
            <Factory size={16} />
            Ordens PCP ({ordens.length})
            {aguardandoLiberacaoPcp > 0 && (
              <Badge variant="secondary" className="ml-1">{aguardandoLiberacaoPcp} para revisar</Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="calendario" className="gap-2">
            <Calendar size={16} />
            Calendário
          </TabsTrigger>
          <TabsTrigger value="mubisys" className="gap-2">
            <ExternalLink size={16} />
            OSs MubiSys
            {osMubiSysQuery.data && (
              <Badge variant="secondary" className="ml-1">
                {osMubiSysQuery.data.itens.length}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="comparativo" className="gap-2">
            <LayoutGrid size={16} />
            Gestão de Prazos
          </TabsTrigger>
          <TabsTrigger value="operador" className="gap-2">
            <ListChecks size={16} />
            O que fazer agora
          </TabsTrigger>
          <TabsTrigger value="gestor-atrasos" className="gap-2">
            <BarChart3 size={16} />
            Gestor de Atrasos
          </TabsTrigger>
          <TabsTrigger value="processos" className="gap-2">
            <ListChecks size={16} />
            Processos
          </TabsTrigger>
        </TabsList>

        {/* ─── Aba: Ordens em Produção ─── */}
        <TabsContent value="producao">
          <div className="flex flex-wrap gap-2 mb-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => listarOrdensQuery.refetch()}
              disabled={listarOrdensQuery.isLoading}
              className="gap-2"
            >
              <RefreshCw size={16} className={listarOrdensQuery.isLoading ? "animate-spin" : ""} />
              Atualizar
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleReclassificarAtivas}
              disabled={reclassificarAtivasMutation.isPending || listarOrdensQuery.isLoading}
              className="gap-2"
            >
              <RefreshCw size={16} className={reclassificarAtivasMutation.isPending ? "animate-spin" : ""} />
              {reclassificarAtivasMutation.isPending ? "Lendo composições do MubiSys..." : "Reclassificar O.S. ativas"}
            </Button>
          </div>

          <div className="space-y-4">
            {ordens.length === 0 ? (
              <Card className="p-10 text-center">
                <Factory className="mx-auto mb-3 text-gray-300" size={40} />
                <p className="text-gray-600 font-medium">Nenhuma ordem de produção ativa</p>
                <p className="text-sm text-gray-500 mt-1">
                  As O.S. sem nota fiscal entram automaticamente aqui após a sincronização com o MubiSys.
                </p>
              </Card>
            ) : (
              ordens.map((ordem) => {
                const setoresAtivos = ordem.setores.filter((setor) => setor.ativo);
                const precisaRevisao = setoresAtivos.every((setor) => ["projeto", "expedicao"].includes(setor.setorNome));
                const simulacao = calcularSimulacaoOrdem(
                  ordem,
                  processosPcpQuery.data ?? [],
                  processosPrecificacaoQuery.data,
                );
                return (
                <Card
                  key={ordem.id}
                  className="p-4 md:p-6 hover:shadow-lg transition-shadow cursor-pointer"
                  onClick={() => setSelectedOrdem(ordem)}
                >
                  <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-4 pb-4 border-b">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-lg font-bold text-gray-900">OS {ordem.osNumero}</h3>
                        <PCPLinkMubiSys
                          ordemId={ordem.id}
                          osNumero={ordem.osNumero}
                          mubisysOsId={ordem.mubisysOsId}
                          compacto
                        />
                        <span className={`px-2 py-1 rounded text-xs font-semibold ${STATUS_COLORS[ordem.statusGeral]}`}>
                          {STATUS_LABELS[ordem.statusGeral]}
                        </span>
                        {ordem.despachoStatus === "aguardando_despacho" && (
                          <span className="px-2 py-1 rounded text-xs font-semibold bg-violet-100 text-violet-800">
                            Despacho — aguardando confirmação
                          </span>
                        )}
                        {ordem.despachoStatus === "aguardando_nf" && (
                          <span className="px-2 py-1 rounded text-xs font-semibold bg-gray-100 text-gray-700">
                            Aguardando NF
                          </span>
                        )}
                        {ordem.statusLiberacaoPcp === "aguardando_revisao" && (
                          <Badge variant="outline" className="border-sky-300 bg-sky-50 text-sky-800">
                            Aguardando revisão do supervisor
                          </Badge>
                        )}
                        {precisaRevisao && <Badge variant="outline" className="border-amber-400 text-amber-800">Revisar setores</Badge>}
                      </div>
                      <p className="text-sm text-gray-600 mt-1">{ordem.clienteNome}</p>
                    </div>
                    <div className="flex flex-col md:text-right">
                      <p className="text-sm text-gray-500">Entrega prometida no MubiSys</p>
                      <p className="font-semibold text-gray-900">
                        {ordem.dataEntregaMubiSys
                          ? formatarDataPcp(ordem.dataEntregaMubiSys)
                          : atualizandoPrazosMubiSys
                            ? "Verificando no MubiSys…"
                            : falhaAtualizacaoPrazosMubiSys
                              ? "Não foi possível confirmar"
                              : "Não informada"}
                      </p>
                      <p className="text-xs text-gray-400 mt-1">
                        Prazo interno PCP: {formatarDataPcp(ordem.dataPrazo)}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Setores</p>
                    <div className="flex flex-wrap gap-2">
                      {setoresAtivos.length > 0 ? (
                        setoresAtivos.map((setor) => (
                          <div
                            key={setor.id}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium ${STATUS_COLORS[setor.status]} ${setor.emRisco ? "ring-2 ring-yellow-400" : ""}`}
                            title={`${setor.setorNome} — ${STATUS_LABELS[setor.status]}`}
                          >
                            <div className="flex items-center gap-1">
                              {setor.emRisco && <Zap size={11} />}
                              <span>
                                {nomeSetor(setor.setorNome)}
                                {setor.setorNome === "solda" && ordem.materiaisSolda?.length
                                  ? ` · ${ordem.materiaisSolda.join(", ")}`
                                  : ""}
                                {setor.setorNome === "solda" && Number(setor.cargaPrevista) > 0
                                  ? ` · ${Number(setor.cargaPrevista).toLocaleString("pt-BR")} ${setor.cargaUnidade}`
                                  : ""}
                              </span>
                            </div>
                          </div>
                        ))
                      ) : (
                        <p className="text-xs text-gray-400">Nenhum setor definido</p>
                      )}
                    </div>
                  </div>

                  <section
                    className="mt-4 rounded-lg border border-sky-200 bg-sky-50/70 p-3"
                    aria-label={`Simulação de tempo da O.S. ${ordem.osNumero}`}
                    onClick={(event) => event.stopPropagation()}
                  >
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="text-sm font-semibold text-sky-950">Simulação de fabricação pela Precificação</p>
                        <p className="text-xs text-sky-800">
                          Esforço conhecido: {(simulacao.minutosPessoaConhecidos / 60).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} h-pessoa
                          {simulacao.etapasPendentes > 0 && ` · ${simulacao.etapasPendentes} etapa(s) pendente(s)`}
                        </p>
                      </div>
                      <div className="text-sm font-semibold text-sky-950 sm:text-right">
                        {simulacao.caminhoCriticoDias !== null
                          ? `Duração teórica: ${simulacao.caminhoCriticoDias.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} dias úteis`
                          : "Duração total incompleta"}
                      </div>
                    </div>
                    <details className="mt-2 border-t border-sky-200 pt-2">
                      <summary className="cursor-pointer text-xs font-medium text-sky-900">Ver cálculo por etapa</summary>
                      {simulacao.etapas.length === 0 ? (
                        <p className="mt-2 text-xs text-sky-900">Esta O.S. ainda não tem etapas ativas para simular.</p>
                      ) : (
                        <ul className="mt-2 space-y-1.5">
                          {simulacao.etapas.map((etapa) => (
                            <li key={`${ordem.id}-${etapa.setorNome}`} className="flex flex-col gap-0.5 text-xs text-sky-950 sm:flex-row sm:items-center sm:justify-between">
                              <span>
                                {nomeSetor(etapa.setorNome)}
                                {etapa.carga !== null && ` · ${etapa.carga.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} ${etapa.unidade}`}
                              </span>
                              {etapa.pendencia ? (
                                <span className="text-amber-800">{etapa.pendencia}</span>
                              ) : (
                                <span>
                                  {formatarDuracao(etapa.minutosPessoa ?? 0)}-pessoa · {formatarDuracao(etapa.minutosRelogio ?? 0)} de relógio
                                </span>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                      <p className="mt-2 text-[11px] text-sky-800">
                        Jornada líquida da Precificação: {processosPrecificacaoQuery.data?.horasLiquidasPorDia !== null && processosPrecificacaoQuery.data?.horasLiquidasPorDia !== undefined
                          ? `${processosPrecificacaoQuery.data.horasLiquidasPorDia.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} h por pessoa/dia`
                          : "pendente"}. O cálculo segue as dependências entre etapas e ainda não inclui fila de outras O.S. nem ausências da equipe.
                      </p>
                    </details>
                  </section>

                  <div className="flex gap-2 mt-4 pt-4 border-t">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={(e) => { e.stopPropagation(); setOrdemEditada(ordem); }}
                      className="gap-1"
                    >
                      <Pencil size={14} />Editar O.S.
                    </Button>
                    {ordem.statusLiberacaoPcp === "aguardando_revisao" && podeLiberarPcp && (
                      <Button
                        size="sm"
                        onClick={event => {
                          event.stopPropagation();
                          liberarParaProducaoMutation.mutate({ ordemId: ordem.id });
                        }}
                        disabled={liberarParaProducaoMutation.isPending}
                        className="gap-1 bg-emerald-700 hover:bg-emerald-800"
                      >
                        <CheckCircle2 size={14} />Liberar para produção
                      </Button>
                    )}
                    {precisaRevisao && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={(e) => { e.stopPropagation(); reclassificarMutation.mutate({ ordemId: ordem.id }); }}
                        disabled={reclassificarMutation.isPending}
                        className="gap-1"
                      >
                        <RefreshCw size={14} className={reclassificarMutation.isPending ? "animate-spin" : ""} />Atualizar setores
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={(e) => { e.stopPropagation(); handleVerificarAtrasos(ordem.id); }}
                      disabled={verificarAtrasosM.isPending}
                      className="gap-1"
                    >
                      <AlertCircle size={14} />
                      Verificar Atrasos
                    </Button>
                    {ordem.despachoStatus === "aguardando_despacho" && podeDespachar && (
                      <Button
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          marcarDespachadoMutation.mutate({ ordemId: ordem.id });
                        }}
                        disabled={marcarDespachadoMutation.isPending}
                        className="gap-1 bg-violet-700 hover:bg-violet-800"
                      >
                        <CheckCircle2 size={14} />
                        Despachado
                      </Button>
                    )}
                  </div>
                </Card>
                );
              })
            )}
          </div>
        </TabsContent>

        <TabsContent value="calendario">
          <PCPCalendario
            ordens={ordensParaCalendarios}
            onEditarOrdem={ordem => setOrdemEditada(ordem)}
          />
        </TabsContent>

        <TabsContent value="comparativo">
          <PCPCalendarioComparativo
            ordens={ordensParaCalendarios}
            atualizandoPrazos={atualizandoPrazosMubiSys}
            onAtualizarPrazos={handleAtualizarPrazosMubiSys}
            podeConcluir={podeLiberarPcp}
          />
        </TabsContent>

        <TabsContent value="operador">
          <PCPOperadorView
            ordens={ordensParaCalendarios}
            busy={salvarStatusEtapaMutation.isPending || marcarDespachadoMutation.isPending}
            podeDespachar={podeDespachar}
            onStatusChange={atualizarStatusEtapa}
          />
        </TabsContent>

        <TabsContent value="gestor-atrasos">
          <PCPGestorAtrasosView ordens={ordensParaCalendarios} />
        </TabsContent>

        {/* ─── Aba: OSs MubiSys ─── */}
        <TabsContent value="mubisys">
          {/* Filtros */}
          <Card className="p-4 mb-4">
            <div className="flex flex-wrap gap-3 items-end">
              <div className="flex-1 min-w-[180px]">
                <label className="text-xs font-medium text-gray-600 mb-1 block">Status</label>
                <Select value={statusFiltro} onValueChange={setStatusFiltro}>
                  <SelectTrigger className="h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="TODOS">Todos</SelectItem>
                    <SelectItem value="PENDENTE">Pendente</SelectItem>
                    <SelectItem value="PRODUCAO">Em Produção</SelectItem>
                    <SelectItem value="CONCLUIDO">Concluído</SelectItem>
                    <SelectItem value="ENTREGUE">Entregue</SelectItem>
                    <SelectItem value="CANCELADO">Cancelado</SelectItem>
                    <SelectItem value="PAUSADO">Pausado</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium text-gray-600 mb-1 block">Data inicial</label>
                <Input type="date" value={dataInicial} onChange={(e) => setDataInicial(e.target.value)} className="h-9 w-36" />
              </div>
              <div>
                <label className="text-xs font-medium text-gray-600 mb-1 block">Data final</label>
                <Input type="date" value={dataFinal} onChange={(e) => setDataFinal(e.target.value)} className="h-9 w-36" />
              </div>
              <div className="flex-1 min-w-[200px]">
                <label className="text-xs font-medium text-gray-600 mb-1 block">Buscar</label>
                <div className="relative">
                  <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
                  <Input
                    placeholder="OS, cliente, trabalho..."
                    value={buscaMubiSys}
                    onChange={(e) => setBuscaMubiSys(e.target.value)}
                    className="h-9 pl-8"
                  />
                </div>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => osMubiSysQuery.refetch()}
                disabled={osMubiSysQuery.isLoading}
                className="gap-2 h-9"
              >
                <RefreshCw size={14} className={osMubiSysQuery.isLoading ? "animate-spin" : ""} />
                Buscar
              </Button>
            </div>
          </Card>

          {/* Resumo */}
          {osMubiSysQuery.data && (
            <div className="flex items-center gap-4 mb-4 text-sm text-gray-600">
              <span>
                <strong>{osMubiSysQuery.data.itens.length}</strong> OSs encontradas
                {!osMubiSysQuery.data.completo && " (resultado parcial)"}
              </span>
              <span>·</span>
              <span><strong>{osImportadas.size}</strong> já importadas para o PCP</span>
              <span>·</span>
              <span className="text-blue-600"><strong>{osFiltradas.filter((o: any) => !osImportadas.has(String(o.sequencial_ordem))).length}</strong> disponíveis para importar</span>
            </div>
          )}
          <p className="mb-3 text-sm text-gray-500">
            Esta lista mostra apenas O.S. sem NF emitida. Após a emissão, a ordem segue para Despacho.
          </p>

          {/* Lista de OSs */}
          {osMubiSysQuery.isLoading ? (
            <div className="flex items-center justify-center py-16 text-gray-500">
              <Loader2 className="animate-spin mr-2" size={20} />
              Buscando OSs no MubiSys...
            </div>
          ) : osMubiSysQuery.error ? (
            <Card className="p-8 text-center">
              <WifiOff className="mx-auto mb-3 text-amber-500" size={32} />
              <p className="text-amber-700 font-medium">
                {erroLimiteMubiSys ? "O MubiSys limitou temporariamente as consultas" : "Erro ao conectar com o MubiSys"}
              </p>
              <p className="text-sm text-gray-500 mt-1">
                {erroLimiteMubiSys
                  ? "O sistema já tentou novamente. Aguarde um pouco e clique em Buscar."
                  : osMubiSysQuery.error.message}
              </p>
            </Card>
          ) : osFiltradas.length === 0 ? (
            <Card className="p-8 text-center">
              <Package className="mx-auto mb-3 text-gray-300" size={32} />
              <p className="text-gray-600">Nenhuma O.S. sem NF encontrada com os filtros aplicados</p>
            </Card>
          ) : (
            <div className="space-y-2">
              {osFiltradas.map((os: any) => {
                const jaImportada = osImportadas.has(String(os.sequencial_ordem));
                return (
                  <Card
                    key={os.id}
                    className={`p-4 transition-all ${jaImportada ? "opacity-60 bg-gray-50" : "hover:shadow-md"}`}
                  >
                    <div className="flex flex-col md:flex-row md:items-center gap-3">
                      {/* Número OS */}
                      <div className="w-20 shrink-0">
                        <p className="text-xs text-gray-500">OS</p>
                        <p className="font-bold text-gray-900 text-lg">#{os.sequencial_ordem}</p>
                      </div>

                      {/* Informações */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <span className={`px-2 py-0.5 rounded text-xs font-semibold ${MUBISYS_STATUS_COLORS[os.status] ?? "bg-gray-100 text-gray-700"}`}>
                            {os.status}
                          </span>
                          {os.prazo && (
                            <span className="text-xs text-gray-500 flex items-center gap-1">
                              <Clock size={11} />
                              {os.prazo}
                            </span>
                          )}
                          {os.logistica && (
                            <span className="text-xs text-gray-500">{os.logistica}</span>
                          )}
                        </div>
                        <p className="font-semibold text-gray-900 truncate">{os.nome_trabalho || "Sem título"}</p>
                        <div className="flex items-center gap-3 mt-1 text-sm text-gray-600">
                          <span className="flex items-center gap-1">
                            <User size={12} />
                            {os.cliente}
                          </span>
                          {os.vendedor && (
                            <span className="text-xs text-gray-400">Vendedor: {os.vendedor}</span>
                          )}
                        </div>
                      </div>

                      {/* Datas e Valor */}
                      <div className="shrink-0 text-right hidden md:block">
                        <p className="text-xs text-gray-500 flex items-center gap-1 justify-end">
                          <Calendar size={11} />
                          {os.data_cadastro ? new Date(os.data_cadastro).toLocaleDateString("pt-BR") : "—"}
                        </p>
                        {os.data_entrega && (
                          <p className="text-xs text-orange-600 mt-0.5">
                            Entrega: {new Date(os.data_entrega).toLocaleDateString("pt-BR")}
                          </p>
                        )}
                        {os.valor_total > 0 && (
                          <p className="text-sm font-semibold text-gray-800 mt-1">
                            {Number(os.valor_total).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                          </p>
                        )}
                      </div>

                      {/* Ação */}
                      <div className="shrink-0">
                        {jaImportada ? (
                          <div className="flex items-center gap-1.5 text-green-600 text-sm font-medium px-3 py-2">
                            <CheckCircle2 size={16} />
                            Importada
                          </div>
                        ) : (
                          <Button
                            size="sm"
                            onClick={() => handleImportarOS(os)}
                            disabled={importandoId === os.id}
                            className="gap-2 whitespace-nowrap"
                          >
                            {importandoId === os.id ? (
                              <Loader2 size={14} className="animate-spin" />
                            ) : (
                              <Download size={14} />
                            )}
                            {importandoId === os.id ? "Importando..." : "Importar para PCP"}
                          </Button>
                        )}
                      </div>
                    </div>

                    {/* Itens */}
                    {os.itens && os.itens.length > 0 && (
                      <div className="mt-3 pt-3 border-t flex flex-wrap gap-1.5">
                        {os.itens.slice(0, 4).map((item: any, i: number) => (
                          <span key={i} className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded">
                            {item.item}
                          </span>
                        ))}
                        {os.itens.length > 4 && (
                          <span className="text-xs text-gray-400">+{os.itens.length - 4} itens</span>
                        )}
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value="processos">
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <Card className="p-4 md:p-5">
              <div className="mb-4 flex items-start justify-between gap-3 border-b pb-3">
                <div>
                  <h2 className="text-lg font-semibold text-gray-900">Processos do PCP</h2>
                  <p className="mt-1 text-sm text-gray-600">Vincule o processo à Precificação e defina o responsável padrão das novas etapas.</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="secondary">{processosPcpQuery.data?.length ?? 0}</Badge>
                  <Button
                    type="button"
                    size="sm"
                    className="gap-2"
                    onClick={() => setDialogNovoProcesso(true)}
                    disabled={!podeLiberarPcp}
                  >
                    <Plus size={14} aria-hidden="true" />
                    Novo processo
                  </Button>
                </div>
              </div>
              {processosPcpQuery.isLoading ? (
                <div className="flex min-h-24 items-center justify-center gap-2 text-sm text-gray-600" role="status">
                  <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                  Carregando os processos do PCP...
                </div>
              ) : processosPcpQuery.isError ? (
                <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" role="alert">
                  <AlertCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <p>{processosPcpQuery.error.message}</p>
                </div>
              ) : (processosPcpQuery.data?.length ?? 0) === 0 ? (
                <p className="rounded-lg border border-dashed p-4 text-sm text-gray-600">
                  Nenhum processo foi cadastrado no PCP.
                </p>
              ) : (
                <ol className="divide-y" aria-label="Processos configurados no PCP">
                  {processosPcpQuery.data?.map((processo, index) => {
                    const capacidade = capacidadePorProcesso.get(processo.chave);
                    const padraoId = capacidade?.colaboradorPadraoId ?? "";
                    const selecionadoId = colaboradorPadraoRascunhos[processo.chave] ?? padraoId;
                    const padraoAtivo = Boolean(padraoId && padraoId === selecionadoId);
                    const removerPadrao = Boolean(padraoId && (!selecionadoId || padraoAtivo));
                    const selecionadoEstaAtivo = colaboradorAtivoPorId.has(selecionadoId);
                    const estaSalvando = salvarColaboradorPadraoMutation.isPending
                      && salvarColaboradorPadraoMutation.variables?.setorNome === processo.chave;
                    const vinculosAtuais = processo.vinculos.length > 0
                      ? processo.vinculos
                      : processo.precificacaoCentro && processo.precificacaoProcesso
                        ? [{ precificacaoCentro: processo.precificacaoCentro, precificacaoProcesso: processo.precificacaoProcesso, sequencia: 0 }]
                        : [];
                    const chavesVinculadas = new Set(vinculosAtuais.map(vinculo => JSON.stringify([vinculo.precificacaoCentro, vinculo.precificacaoProcesso])));
                    const atualizarVinculo = (chave: string, selecionado: boolean) => {
                      const novosVinculos = new Map(vinculosAtuais.map(vinculo => [
                        JSON.stringify([vinculo.precificacaoCentro, vinculo.precificacaoProcesso]),
                        { precificacaoCentro: vinculo.precificacaoCentro, precificacaoProcesso: vinculo.precificacaoProcesso },
                      ]));
                      if (selecionado) {
                        const opcao = opcoesProcessosPrecificacao.find(item => item.value === chave);
                        if (opcao) novosVinculos.set(chave, { precificacaoCentro: opcao.centro, precificacaoProcesso: opcao.processo });
                      } else {
                        novosVinculos.delete(chave);
                      }
                      salvarVinculoProcessoMutation.mutate({ id: processo.id, vinculos: [...novosVinculos.values()] });
                    };
                    const resumoVinculos = vinculosAtuais.length === 0
                      ? "Vincular à Precificação"
                      : vinculosAtuais.length === 1
                        ? vinculosAtuais[0].precificacaoProcesso
                        : `${vinculosAtuais.length} processos vinculados`;
                    return (
                      <li key={processo.id} className="grid min-h-14 grid-cols-1 items-center gap-3 py-3 lg:grid-cols-[minmax(9rem,0.8fr)_minmax(16rem,1fr)_minmax(18rem,1.15fr)] lg:gap-4">
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gray-100 text-xs font-semibold text-gray-600">
                            {index + 1}
                          </span>
                          <div className="min-w-0">
                            <span className="block truncate text-sm font-medium text-gray-800">{processo.nome}</span>
                            {!processo.padrao && <span className="text-xs text-gray-500">Personalizado</span>}
                          </div>
                        </div>
                        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                          <Select
                            value={selecionadoId || "nenhum"}
                            onValueChange={value => setColaboradorPadraoRascunhos(atuais => ({
                              ...atuais,
                              [processo.chave]: value === "nenhum" ? "" : value,
                            }))}
                            disabled={!podeLiberarPcp || colaboradoresPcpQuery.isLoading}
                          >
                            <SelectTrigger className="h-9 min-w-0 text-xs" aria-label={`Colaborador padrão de ${processo.nome}`}>
                              <SelectValue placeholder="Colaborador padrão" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="nenhum">Sem padrão</SelectItem>
                              {padraoId && !colaboradorAtivoPorId.has(padraoId) && (
                                <SelectItem value={padraoId}>
                                  {capacidade?.colaboradorPadraoNome ?? "Colaborador cadastrado"} · inativo
                                </SelectItem>
                              )}
                              {colaboradoresPcpQuery.data?.map(colaborador => (
                                <SelectItem key={colaborador.id} value={colaborador.id}>{colaborador.nome}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          {podeLiberarPcp ? (
                            <Button
                              type="button"
                              size="sm"
                              variant={padraoAtivo ? "secondary" : "outline"}
                              className="h-9 shrink-0 gap-1.5 px-2.5"
                              aria-label={removerPadrao ? `Remover padrão de ${processo.nome}` : `Definir padrão de ${processo.nome}`}
                              disabled={estaSalvando || (!removerPadrao && (!selecionadoId || !selecionadoEstaAtivo))}
                              onClick={() => salvarColaboradorPadraoMutation.mutate({
                                setorNome: processo.chave,
                                colaboradorId: removerPadrao ? null : selecionadoId,
                              })}
                            >
                              <Star size={14} className={padraoAtivo ? "fill-amber-400 text-amber-500" : ""} />
                              <span className="text-xs">{estaSalvando ? "Salvando" : padraoAtivo ? "Padrão" : removerPadrao ? "Remover" : "Definir"}</span>
                            </Button>
                          ) : capacidade?.colaboradorPadraoNome ? (
                            <Badge variant="outline" className="shrink-0 gap-1">
                              <Star size={12} className="fill-amber-400 text-amber-500" />
                              <span className="max-w-32 truncate">{capacidade.colaboradorPadraoNome}</span>
                            </Badge>
                          ) : null}
                        </div>
                        <div className="min-w-0">
                          <Popover>
                            <PopoverTrigger asChild>
                              <Button
                                type="button"
                                variant="outline"
                                className="h-9 w-full justify-between gap-2 px-3 text-left text-xs font-normal"
                                aria-label={`Selecionar processos da Precificação para ${processo.nome}`}
                                disabled={!podeLiberarPcp || salvarVinculoProcessoMutation.isPending || !processosPrecificacaoQuery.data?.configurado}
                              >
                                <span className="truncate">{resumoVinculos}</span>
                                <span className="text-slate-500" aria-hidden="true">⌄</span>
                              </Button>
                            </PopoverTrigger>
                            <PopoverContent align="start" collisionPadding={12} className="w-[min(24rem,calc(100vw-2rem))] p-2">
                              <p className="px-2 pb-2 text-xs text-gray-600">Selecione um ou mais processos equivalentes.</p>
                              <div className="max-h-72 space-y-3 overflow-y-auto">
                                {vinculosAtuais.filter(vinculo => !opcoesProcessosPrecificacao.some(opcao => opcao.centro === vinculo.precificacaoCentro && opcao.processo === vinculo.precificacaoProcesso)).map(vinculo => {
                                  const chave = JSON.stringify([vinculo.precificacaoCentro, vinculo.precificacaoProcesso]);
                                  return (
                                    <label key={chave} className="flex cursor-pointer items-start gap-2 rounded-md bg-amber-50 px-2 py-2 text-xs text-amber-900">
                                      <Checkbox checked onCheckedChange={checked => atualizarVinculo(chave, checked === true)} disabled={salvarVinculoProcessoMutation.isPending} />
                                      <span>{vinculo.precificacaoCentro} · {vinculo.precificacaoProcesso} <span className="font-medium">(indisponível)</span></span>
                                    </label>
                                  );
                                })}
                                {(processosPrecificacaoQuery.data?.centros ?? []).map(centro => (
                                  <div key={centro.nome}>
                                    <p className="px-2 pb-1 text-xs font-semibold text-gray-500">{centro.nome}</p>
                                    <div className="space-y-0.5">
                                      {centro.processos.map(item => {
                                        const chave = JSON.stringify([centro.nome, item.nome]);
                                        return (
                                          <label key={chave} className="flex cursor-pointer items-start gap-2 rounded-md px-2 py-2 text-xs text-gray-800 hover:bg-gray-100">
                                            <Checkbox checked={chavesVinculadas.has(chave)} onCheckedChange={checked => atualizarVinculo(chave, checked === true)} disabled={salvarVinculoProcessoMutation.isPending} />
                                            <span>{item.nome}</span>
                                          </label>
                                        );
                                      })}
                                    </div>
                                  </div>
                                ))}
                              </div>
                              {vinculosAtuais.length > 0 && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className="mt-2 h-8 w-full justify-center text-xs"
                                  disabled={salvarVinculoProcessoMutation.isPending}
                                  onClick={() => salvarVinculoProcessoMutation.mutate({ id: processo.id, vinculos: [] })}
                                >
                                  Limpar vínculos
                                </Button>
                              )}
                            </PopoverContent>
                          </Popover>
                          {vinculosAtuais.length > 1 && (
                            <p className="mt-1 truncate px-1 text-[11px] text-gray-500" title={vinculosAtuais.map(vinculo => `${vinculo.precificacaoCentro} · ${vinculo.precificacaoProcesso}`).join("; ")}>
                              {vinculosAtuais.map(vinculo => vinculo.precificacaoProcesso).join(" · ")}
                            </p>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </Card>

            <Card className="p-4 md:p-5">
              <div className="mb-4 flex items-start justify-between gap-3 border-b pb-3">
                <div>
                  <h2 className="text-lg font-semibold text-gray-900">Processos da Precificação</h2>
                  <p className="mt-1 text-sm text-gray-600">Cadastros agrupados pelos centros de custo.</p>
                </div>
                {processosPrecificacaoQuery.data?.configurado && (
                  <Badge variant="secondary">{quantidadeProcessosPrecificacao}</Badge>
                )}
              </div>

              {processosPrecificacaoQuery.isLoading ? (
                <div className="flex min-h-24 items-center justify-center gap-2 text-sm text-gray-600" role="status">
                  <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                  Carregando os processos cadastrados...
                </div>
              ) : processosPrecificacaoQuery.isError ? (
                <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" role="alert">
                  <AlertCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <p>{processosPrecificacaoQuery.error.message}</p>
                </div>
              ) : !processosPrecificacaoQuery.data?.configurado ? (
                <p className="rounded-lg border border-dashed p-4 text-sm text-gray-600">
                  A Precificação ainda não tem um cadastro compartilhado.
                </p>
              ) : processosPrecificacaoQuery.data.centros.length === 0 ? (
                <p className="rounded-lg border border-dashed p-4 text-sm text-gray-600">
                  Nenhum processo foi cadastrado nos centros de custo.
                </p>
              ) : (
                <div className="space-y-4">
                  {processosPrecificacaoQuery.data.centros.map((centro) => (
                    <section key={centro.nome} aria-label={`Processos do centro ${centro.nome}`}>
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-gray-800">{centro.nome}</h3>
                        <span className="text-xs text-gray-500">
                          {centro.processos.length} {centro.processos.length === 1 ? "processo" : "processos"}
                        </span>
                      </div>
                      <ul className="divide-y rounded-lg border px-3">
                        {centro.processos.map((processo, index) => (
                          <li key={`${processo.nome}-${index}`} className="flex min-h-14 flex-col justify-center gap-1 py-2 text-sm text-gray-700 sm:flex-row sm:items-center sm:justify-between">
                            <span>{processo.nome}</span>
                            <span className="text-xs text-gray-500">
                              {processo.minutosPessoaPorUnidade !== null
                                ? `${processo.minutosPessoaPorUnidade.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} min-pessoa/${processo.unidade} · ${(processo.minutosPessoaPorUnidade / processo.trabalhadoresSimultaneos).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} min de relógio/${processo.unidade}`
                                : processo.statusTempo === "rateio_pendente"
                                  ? "Rateio de capacidade pendente"
                                  : processo.statusTempo === "volume_pendente"
                                    ? "Volume de referência pendente"
                                    : "Equipe ou jornada pendente"}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </section>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </TabsContent>
      </Tabs>

      <Dialog open={dialogNovoProcesso} onOpenChange={setDialogNovoProcesso}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Novo processo do PCP</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label htmlFor="pcp-novo-processo" className="mb-2 block text-sm font-medium text-gray-700">
                Nome do processo
              </label>
              <Input
                id="pcp-novo-processo"
                autoFocus
                maxLength={128}
                placeholder="Ex.: Preparação de superfície"
                value={novoProcessoNome}
                onChange={(event) => setNovoProcessoNome(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && novoProcessoNome.trim() && !criarProcessoPcpMutation.isPending) {
                    criarProcessoPcpMutation.mutate({ nome: novoProcessoNome.trim() });
                  }
                }}
              />
            </div>
            <p className="text-xs text-gray-500">
              Depois de cadastrar, selecione o processo equivalente da Precificação na lista.
            </p>
            <Button
              className="w-full gap-2"
              onClick={() => criarProcessoPcpMutation.mutate({ nome: novoProcessoNome.trim() })}
              disabled={!novoProcessoNome.trim() || criarProcessoPcpMutation.isPending}
            >
              {criarProcessoPcpMutation.isPending ? (
                <><Loader2 size={16} className="animate-spin" />Cadastrando...</>
              ) : (
                <><Plus size={16} />Cadastrar processo</>
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Dialog: Criar Ordem Manual */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Criar Ordem de Produção</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Número da OS (MubiSys)
              </label>
              <Input
                placeholder="Ex: 6951"
                value={osNumero}
                onChange={(e) => setOsNumero(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") handleCriarOrdem(); }}
              />
              <p className="text-xs text-gray-500 mt-1">
                Informe o número sequencial da OS no MubiSys. Os dados serão buscados automaticamente.
              </p>
            </div>
            <Button
              onClick={handleCriarOrdem}
              disabled={criarOrdemMutation.isPending}
              className="w-full gap-2"
            >
              {criarOrdemMutation.isPending ? (
                <><Loader2 size={16} className="animate-spin" />Buscando no MubiSys...</>
              ) : (
                <><ArrowRight size={16} />Criar Ordem</>
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Dialog: Detalhes da Ordem */}
      {selectedOrdem && (
        <Dialog open={!!selectedOrdem} onOpenChange={() => setSelectedOrdem(null)}>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>OS {selectedOrdem.osNumero} — {selectedOrdem.clienteNome}</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-sm text-gray-500">Status</p>
                  <span className={`px-2 py-1 rounded text-xs font-semibold ${STATUS_COLORS[selectedOrdem.statusGeral]}`}>
                    {STATUS_LABELS[selectedOrdem.statusGeral]}
                  </span>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Entrega prometida no MubiSys</p>
                  <p className="font-semibold">
                    {selectedOrdem.dataEntregaMubiSys
                      ? formatarDataPcp(selectedOrdem.dataEntregaMubiSys)
                      : atualizandoPrazosMubiSys
                        ? "Verificando no MubiSys…"
                        : falhaAtualizacaoPrazosMubiSys
                          ? "Não foi possível confirmar"
                          : "Não informada"}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Prazo interno PCP</p>
                  <p className="font-semibold">{formatarDataPcp(selectedOrdem.dataPrazo)}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">Dias Úteis</p>
                  <p className="font-semibold">{selectedOrdem.diasUteisTotais} dias</p>
                </div>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-sm text-gray-500">Despacho</p>
                <p className="font-semibold">
                  {selectedOrdem.despachoStatus === "aguardando_despacho"
                    ? "Aguardando confirmação"
                    : selectedOrdem.despachoStatus === "despachado"
                      ? selectedOrdem.dataFaturamento
                        ? "Concluído na emissão da NF"
                        : selectedOrdem.despachoAutomatico
                          ? "Concluído automaticamente"
                        : `Concluído${selectedOrdem.despachadoPorNome ? ` por ${selectedOrdem.despachadoPorNome}` : ""}`
                      : "Aguardando NF"}
                </p>
                {selectedOrdem.dataFaturamento && (
                  <p className="text-xs text-gray-500">NF em {new Date(selectedOrdem.dataFaturamento).toLocaleDateString("pt-BR")}</p>
                )}
              </div>
              {selectedOrdem.despachoStatus === "aguardando_despacho" && podeDespachar && (
                <Button
                  onClick={() => marcarDespachadoMutation.mutate({ ordemId: selectedOrdem.id })}
                  disabled={marcarDespachadoMutation.isPending}
                  className="w-full bg-violet-700 hover:bg-violet-800"
                >
                  <CheckCircle2 size={16} className="mr-2" />
                  Confirmar como Despachado
                </Button>
              )}
              {selectedOrdem.setores && selectedOrdem.setores.some((setor) => setor.ativo) && (
                <div>
                  <p className="text-sm font-semibold text-gray-700 mb-2">Setores de Produção</p>
                  <div className="space-y-2">
                    {selectedOrdem.setores.filter((setor) => setor.ativo).map((setor) => (
                      <div key={setor.id} className="flex items-center justify-between p-2 rounded-lg bg-gray-50">
                        <div className="flex min-w-0 flex-col items-start gap-1">
                          {setor.emRisco && <Zap size={14} className="text-yellow-500" />}
                          <span className="text-sm font-medium capitalize">{nomeSetor(setor.setorNome)}</span>
                          {setor.colaboradorNome && (
                            <span className="text-xs text-gray-500">Responsável: {setor.colaboradorNome}</span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-gray-500">
                            até {new Date(setor.dataFimPrevista).toLocaleDateString("pt-BR")}
                          </span>
                          <span className={`px-2 py-0.5 rounded text-xs font-semibold ${STATUS_COLORS[setor.status]}`}>
                            {STATUS_LABELS[setor.status]}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}
      <PCPEditarOrdemDialog
        ordem={ordemEditada}
        open={!!ordemEditada}
        onOpenChange={(open) => !open && setOrdemEditada(null)}
      />
    </div>
  );
}
