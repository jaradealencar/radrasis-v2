import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "wouter";
import {
  ArrowLeft,
  Check,
  Copy,
  DollarSign,
  LoaderCircle,
  RefreshCw,
  Share2,
  UserPlus,
  X,
} from "lucide-react";
import PageHeader from "@/components/PageHeader";
import { trpc, type RouterOutputs } from "@/lib/trpc";

type EstadoModelo = Record<string, unknown>;
type DadosCompartilhados = RouterOutputs["precificacao"]["getSharedState"];
type RespostaSalvamento = RouterOutputs["precificacao"]["saveState"];
type JanelaCalculadora = Window &
  typeof globalThis & {
    openai?: {
      widgetState?: { modelContent: EstadoModelo } | null;
      ocultarRemuneracoes?: boolean;
      setWidgetState?: (value: {
        modelContent: EstadoModelo;
        privateContent?: null;
      }) => Promise<void>;
      flushWidgetState?: () => Promise<void>;
      deleteEmployee?: (value: {
        employeeId: string;
        employeeNumber: string;
        modelContent: EstadoModelo;
      }) => Promise<void>;
    };
  __radrasysPrecificacaoGetState?: () => unknown;
  };
type AguardandoSalvamento = {
  resolve: () => void;
  reject: (reason: Error) => void;
};

function ehObjeto(value: unknown): value is EstadoModelo {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function horarioSalvo(value: Date | null): string | null {
  if (!value) return null;
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(value);
}

export default function Precificacao() {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const estadoInicialFrameRef = useRef<EstadoModelo | null>(null);
  const versaoAtualRef = useRef(0);
  const versaoAplicadaRef = useRef<number | null>(null);
  const estadoPendenteRef = useRef<EstadoModelo | null>(null);
  const aguardandoRef = useRef<AguardandoSalvamento[]>([]);
  const timerRef = useRef<number | null>(null);
  const salvandoRef = useRef(false);
  const alteracoesLocaisRef = useRef(false);
  const flushRef = useRef<() => Promise<void>>(async () => {});
  const agendarSalvamentoRef = useRef<(estado: EstadoModelo) => Promise<void>>(
    async () => {}
  );
  const aplicarEstadoRef = useRef<(estado: EstadoModelo) => void>(() => {});

  const [calculadoraPronta, setCalculadoraPronta] = useState(false);
  const [paginaPronta, setPaginaPronta] = useState(false);
  const [statusSalvamento, setStatusSalvamento] = useState<
    "carregando" | "salvando" | "salvo" | "erro" | "conflito"
  >("carregando");
  const [painelCompartilhamento, setPainelCompartilhamento] = useState(false);
  const [usuarioSelecionado, setUsuarioSelecionado] = useState("");
  const [mensagemCompartilhamento, setMensagemCompartilhamento] = useState("");
  const utils = trpc.useUtils();
  const estadoQuery = trpc.precificacao.getSharedState.useQuery(undefined, {
    refetchInterval: 10_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
  const salvar = trpc.precificacao.saveState.useMutation();
  const excluirColaborador = trpc.precificacao.deleteEmployee.useMutation();
  const usuariosQuery = trpc.precificacao.listShareCandidates.useQuery(
    undefined,
    {
      enabled:
        painelCompartilhamento && Boolean(estadoQuery.data?.canManageSharing),
    }
  );
  const alterarCompartilhamento = trpc.precificacao.changeShare.useMutation({
    onSuccess: async () => {
      setMensagemCompartilhamento("Acesso atualizado.");
      await Promise.all([
        utils.precificacao.listShareCandidates.invalidate(),
        utils.precificacao.getSharedState.invalidate(),
      ]);
    },
    onError: error => setMensagemCompartilhamento(error.message),
  });

  const aplicarPrivacidadeRemuneracao = (ocultar: boolean) => {
    const frameWindow = frameRef.current?.contentWindow as
      | JanelaCalculadora
      | undefined;
    if (!frameWindow) return;
    if (!frameWindow.openai) frameWindow.openai = {};
    frameWindow.openai.ocultarRemuneracoes = ocultar;
    if (frameWindow.document.readyState === "complete") {
      frameWindow.document.dispatchEvent(
        new frameWindow.CustomEvent("radrasys:precificacao:privacy")
      );
    }
  };

  const aplicarEstado = (estado: EstadoModelo) => {
    const frameWindow = frameRef.current?.contentWindow as
      JanelaCalculadora | undefined;
    if (!frameWindow) return;
    if (!frameWindow.openai) frameWindow.openai = {};
    frameWindow.openai.ocultarRemuneracoes =
      estadoQuery.data?.ocultarRemuneracoes ?? false;
    frameWindow.openai.widgetState = { modelContent: estado };
    frameWindow.document.dispatchEvent(
      new frameWindow.CustomEvent("radrasys:precificacao:privacy")
    );
    const evento = new frameWindow.CustomEvent("openai:set_globals", {
      detail: { globals: { widgetState: { modelContent: estado } } },
    });
    frameWindow.document.dispatchEvent(evento);
  };
  aplicarEstadoRef.current = aplicarEstado;

  const marcarCalculadoraPronta = (estado: unknown) => {
    if (ehObjeto(estado)) estadoInicialFrameRef.current = estado;
    const frameWindow = frameRef.current?.contentWindow as
      JanelaCalculadora | undefined;
    if (!frameWindow) return false;
    frameWindow.openai = {
      widgetState: null,
      ocultarRemuneracoes:
        estadoQuery.data?.ocultarRemuneracoes ?? false,
      setWidgetState: ({ modelContent }) =>
        agendarSalvamentoRef.current(modelContent),
      flushWidgetState: () => {
        if (timerRef.current != null) {
          window.clearTimeout(timerRef.current);
          timerRef.current = null;
        }
        return flushRef.current();
      },
      deleteEmployee: async ({ employeeId, employeeNumber, modelContent }) => {
        const salvamentoPendente =
          agendarSalvamentoRef.current(modelContent);
        if (timerRef.current != null) {
          window.clearTimeout(timerRef.current);
          timerRef.current = null;
        }
        try {
          await flushRef.current();
          await salvamentoPendente;
        } catch {
          if (timerRef.current != null) {
            window.clearTimeout(timerRef.current);
            timerRef.current = null;
          }
          estadoPendenteRef.current = null;
          let resposta: RespostaSalvamento;
          try {
            resposta = await excluirColaborador.mutateAsync({
              employeeId,
              employeeNumber,
              estado: modelContent,
              versaoEsperada: versaoAtualRef.current,
            });
          } catch (erro) {
            estadoPendenteRef.current = null;
            alteracoesLocaisRef.current = false;
            const atualizacao = await estadoQuery.refetch();
            if (atualizacao.data?.estado) {
              versaoAtualRef.current = atualizacao.data.versao;
              versaoAplicadaRef.current = atualizacao.data.versao;
              alteracoesLocaisRef.current = false;
              aplicarEstadoRef.current(atualizacao.data.estado);
            }
            setStatusSalvamento("erro");
            throw erro;
          }
          versaoAtualRef.current = resposta.versao;
          versaoAplicadaRef.current = resposta.versao;
          alteracoesLocaisRef.current = false;
          estadoPendenteRef.current = null;
          utils.precificacao.getSharedState.setData(undefined, anterior =>
            anterior
              ? {
                  ...anterior,
                  estado: resposta.estado,
                  versao: resposta.versao,
                  atualizadoEm: resposta.atualizadoEm,
                  atualizadoPorNome: resposta.atualizadoPorNome,
                }
              : anterior
          );
          aplicarEstadoRef.current(resposta.estado);
          setStatusSalvamento("salvo");
        }
      },
    };
    setCalculadoraPronta(true);
    return true;
  };

  const gravarEstado = async (
    estado: EstadoModelo
  ): Promise<RespostaSalvamento> => {
    const resposta = await salvar.mutateAsync({
      estado,
      versaoEsperada: versaoAtualRef.current,
    });
    versaoAtualRef.current = resposta.versao;
    utils.precificacao.getSharedState.setData(undefined, anterior =>
      anterior
        ? {
            ...anterior,
            estado: resposta.estado,
            versao: resposta.versao,
            atualizadoEm: resposta.atualizadoEm,
            atualizadoPorNome: resposta.atualizadoPorNome,
          }
        : anterior
    );
    return resposta;
  };

  flushRef.current = async () => {
    if (salvandoRef.current || !estadoPendenteRef.current) return;
    salvandoRef.current = true;
    let falha = false;
    let conflito = false;
    setStatusSalvamento("salvando");
    try {
      while (estadoPendenteRef.current) {
        const estado = estadoPendenteRef.current;
        estadoPendenteRef.current = null;
        try {
          await gravarEstado(estado);
        } catch (erro) {
          estadoPendenteRef.current = estadoPendenteRef.current ?? estado;
          throw erro;
        }
      }
      alteracoesLocaisRef.current = false;
      setStatusSalvamento("salvo");
      aguardandoRef.current.splice(0).forEach(item => item.resolve());
    } catch (erro) {
      falha = true;
      alteracoesLocaisRef.current = true;
      const mensagem =
        erro instanceof Error ? erro.message : "Falha ao salvar.";
      conflito =
        (erro as { data?: { code?: string } })?.data?.code === "CONFLICT";
      setStatusSalvamento(conflito ? "conflito" : "erro");
      aguardandoRef.current
        .splice(0)
        .forEach(item =>
          item.reject(erro instanceof Error ? erro : new Error(mensagem))
        );
      void utils.precificacao.getSharedState.invalidate();
    } finally {
      salvandoRef.current = false;
      if (estadoPendenteRef.current && !falha && !conflito) {
        timerRef.current = window.setTimeout(
          () => void flushRef.current(),
          100
        );
      }
    }
  };

  agendarSalvamentoRef.current = estado =>
    new Promise<void>((resolve, reject) => {
      estadoPendenteRef.current = estado;
      alteracoesLocaisRef.current = true;
      aguardandoRef.current.push({ resolve, reject });
      setStatusSalvamento("salvando");
      if (timerRef.current != null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => void flushRef.current(), 750);
    });

  useLayoutEffect(() => {
    const receberEstadoInicial = (event: MessageEvent) => {
      if (
        event.origin !== window.location.origin ||
        event.source !== frameRef.current?.contentWindow
      )
        return;
      const dados = event.data as { type?: unknown; state?: unknown } | null;
      if (
        dados?.type !== "radrasys:precificacao:ready" ||
        !ehObjeto(dados.state)
      )
        return;
      marcarCalculadoraPronta(dados.state);
    };
    window.addEventListener("message", receberEstadoInicial);
    return () => window.removeEventListener("message", receberEstadoInicial);
  }, []);

  useEffect(() => {
    const verificarFrame = () => {
      const frameWindow = frameRef.current?.contentWindow as
        | JanelaCalculadora
        | undefined;
      if (!frameWindow) return false;
      try {
        const estado = frameWindow.__radrasysPrecificacaoGetState?.();
        if (ehObjeto(estado)) return marcarCalculadoraPronta(estado);
        if (frameWindow.document.readyState === "complete") {
          return marcarCalculadoraPronta(null);
        }
      } catch {
        return false;
      }
      return false;
    };

    if (verificarFrame()) return;
    const intervalo = window.setInterval(() => {
      if (verificarFrame()) window.clearInterval(intervalo);
    }, 100);
    return () => window.clearInterval(intervalo);
  }, []);

  useEffect(() => {
    if (
      !calculadoraPronta ||
      estadoQuery.isLoading ||
      !estadoQuery.data ||
      estadoQuery.error
    )
      return;
    const dados = estadoQuery.data;
    aplicarPrivacidadeRemuneracao(dados.ocultarRemuneracoes);

    if (versaoAplicadaRef.current === null) {
      versaoAtualRef.current = dados.versao;
      versaoAplicadaRef.current = dados.versao;
      if (dados.estado) {
        aplicarEstadoRef.current(dados.estado);
        setStatusSalvamento("salvo");
      } else if (estadoInicialFrameRef.current) {
        void agendarSalvamentoRef
          .current(estadoInicialFrameRef.current)
          .catch(() => {});
      }
      setPaginaPronta(true);
      return;
    }

    if (dados.versao <= versaoAtualRef.current) return;
    if (
      alteracoesLocaisRef.current ||
      salvandoRef.current ||
      estadoPendenteRef.current
    ) {
      setStatusSalvamento("conflito");
      return;
    }
    if (dados.estado) {
      versaoAtualRef.current = dados.versao;
      versaoAplicadaRef.current = dados.versao;
      aplicarEstadoRef.current(dados.estado);
      setStatusSalvamento("salvo");
    }
  }, [
    calculadoraPronta,
    estadoQuery.data,
    estadoQuery.error,
    estadoQuery.isLoading,
  ]);

  useEffect(
    () => () => {
      if (timerRef.current != null) window.clearTimeout(timerRef.current);
    },
    []
  );

  const recarregarVersaoSalva = async () => {
    if (
      alteracoesLocaisRef.current &&
      !window.confirm(
        "Descartar as alterações locais e abrir a versão salva mais recente?"
      )
    )
      return;
    if (timerRef.current != null) window.clearTimeout(timerRef.current);
    estadoPendenteRef.current = null;
    aguardandoRef.current
      .splice(0)
      .forEach(item =>
        item.reject(
          new Error("Alterações descartadas ao carregar a versão salva.")
        )
      );
    const resultado = await estadoQuery.refetch();
    const dados: DadosCompartilhados | undefined = resultado.data;
    if (!dados?.estado) return;
    versaoAtualRef.current = dados.versao;
    versaoAplicadaRef.current = dados.versao;
    alteracoesLocaisRef.current = false;
    aplicarEstadoRef.current(dados.estado);
    setStatusSalvamento("salvo");
  };

  const copiarLink = async () => {
    const link = `${window.location.origin}/comercial/precificacao`;
    try {
      await navigator.clipboard.writeText(link);
      setMensagemCompartilhamento(
        "Link copiado. A pessoa precisa entrar no Radrasis com a conta autorizada."
      );
      setPainelCompartilhamento(true);
    } catch {
      window.prompt("Copie o link da página", link);
    }
  };

  const candidatos = usuariosQuery.data ?? [];
  const disponiveis = candidatos.filter(usuario => !usuario.compartilhado);
  const compartilhados = candidatos.filter(usuario => usuario.compartilhado);
  const atualizadoEm = horarioSalvo(estadoQuery.data?.atualizadoEm ?? null);
  const statusTexto =
    statusSalvamento === "salvando"
      ? "Salvando alterações…"
      : statusSalvamento === "erro"
        ? "Não foi possível salvar as alterações."
        : statusSalvamento === "conflito"
          ? "Outra pessoa salvou uma versão mais recente."
          : estadoQuery.data?.atualizadoPorNome && atualizadoEm
            ? `Salvo por ${estadoQuery.data.atualizadoPorNome} em ${atualizadoEm}`
            : "Aguardando alterações";

  if (estadoQuery.error) {
    const semAcesso = estadoQuery.error.data?.code === "FORBIDDEN";
    return (
      <div className="space-y-4">
        <PageHeader
          title="Precificação"
          description="Tempos estimados por centro de custo."
          icon={DollarSign}
        />
        <section
          className="rounded-xl border border-border bg-card p-6"
          role="alert"
        >
          <h2 className="text-lg font-semibold">
            {semAcesso
              ? "Acesso ainda não compartilhado"
              : "Não foi possível abrir a página"}
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {semAcesso
              ? "Peça ao responsável por Precificação para compartilhar a página com seu usuário do Radrasis."
              : estadoQuery.error.message}
          </p>
          <Link
            href="/"
            className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-md border border-border px-3 text-sm font-medium text-foreground hover:bg-muted"
          >
            <ArrowLeft size={16} aria-hidden="true" /> Voltar ao início
          </Link>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <PageHeader
        title="Precificação"
        description="Tempos estimados por centro de custo, custos de equipe e capacidade de produção."
        icon={DollarSign}
        actions={
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => void copiarLink()}
              className="inline-flex min-h-11 items-center gap-2 rounded-md border border-border bg-background px-3 text-sm font-medium text-foreground hover:bg-muted"
            >
              <Copy size={16} aria-hidden="true" /> Copiar link
            </button>
            {estadoQuery.data?.canManageSharing && (
              <button
                type="button"
                onClick={() => setPainelCompartilhamento(value => !value)}
                className="inline-flex min-h-11 items-center gap-2 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:opacity-90"
                aria-expanded={painelCompartilhamento}
              >
                <Share2 size={16} aria-hidden="true" /> Compartilhar
              </button>
            )}
          </div>
        }
      />

      <Link
        href="/comercial/produtos"
        className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-primary hover:underline"
      >
        <ArrowLeft size={16} aria-hidden="true" /> Voltar ao Comercial
      </Link>

      {estadoQuery.data?.canManageSharing && painelCompartilhamento && (
        <section
          className="rounded-xl border border-border bg-card p-4"
          aria-labelledby="precificacao-compartilhar-titulo"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2
                id="precificacao-compartilhar-titulo"
                className="text-base font-semibold"
              >
                Compartilhar com alguém do Radrasis
              </h2>
              <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
                Quem receber acesso poderá editar e visualizar todos os dados
                deste cálculo, incluindo remuneração e custos da equipe. A
                pessoa precisa entrar com a própria conta.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPainelCompartilhamento(false)}
              className="inline-flex size-11 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
              aria-label="Fechar compartilhamento"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          {estadoQuery.data.versao === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Aguarde o primeiro salvamento para liberar o acesso compartilhado.
            </p>
          ) : (
            <>
              <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end">
                <label
                  className="grid flex-1 gap-1.5 text-sm font-medium"
                  htmlFor="precificacao-colaborador"
                >
                  Colaborador
                  <select
                    id="precificacao-colaborador"
                    value={usuarioSelecionado}
                    onChange={event =>
                      setUsuarioSelecionado(event.target.value)
                    }
                    className="min-h-11 rounded-md border border-input bg-background px-3 text-foreground"
                  >
                    <option value="">Selecione uma conta ativa</option>
                    {disponiveis.map(usuario => (
                      <option key={usuario.id} value={usuario.id}>
                        {usuario.name} · {usuario.role}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  disabled={
                    !usuarioSelecionado || alterarCompartilhamento.isPending
                  }
                  onClick={() =>
                    usuarioSelecionado &&
                    alterarCompartilhamento.mutate({
                      userId: usuarioSelecionado,
                      compartilhar: true,
                    })
                  }
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {alterarCompartilhamento.isPending ? (
                    <LoaderCircle
                      size={16}
                      className="animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <UserPlus size={16} aria-hidden="true" />
                  )}
                  Conceder acesso
                </button>
              </div>
              {usuariosQuery.isLoading && (
                <p className="mt-3 text-sm text-muted-foreground">
                  Carregando usuários…
                </p>
              )}
              {usuariosQuery.isError && (
                <p className="mt-3 text-sm text-destructive" role="alert">
                  Não foi possível carregar a lista de usuários.
                </p>
              )}
              {!usuariosQuery.isLoading &&
                disponiveis.length === 0 &&
                compartilhados.length === 0 && (
                  <p className="mt-3 text-sm text-muted-foreground">
                    Nenhuma outra conta ativa do Radrasis foi encontrada.
                  </p>
                )}
              <div className="mt-4 border-t border-border pt-3">
                <h3 className="text-sm font-semibold">Acessos concedidos</h3>
                {compartilhados.length ? (
                  <ul className="mt-2 divide-y divide-border">
                    {compartilhados.map(usuario => (
                      <li
                        key={usuario.id}
                        className="flex min-h-12 items-center justify-between gap-3 py-2 text-sm"
                      >
                        <span>
                          {usuario.name}{" "}
                          <span className="text-muted-foreground">
                            · {usuario.role}
                          </span>
                        </span>
                        <button
                          type="button"
                          disabled={alterarCompartilhamento.isPending}
                          onClick={() =>
                            alterarCompartilhamento.mutate({
                              userId: usuario.id,
                              compartilhar: false,
                            })
                          }
                          className="min-h-10 rounded-md px-3 font-medium text-destructive hover:bg-muted disabled:opacity-50"
                        >
                          Remover acesso
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-sm text-muted-foreground">
                    Nenhum colaborador adicionado.
                  </p>
                )}
              </div>
              {mensagemCompartilhamento && (
                <p
                  className="mt-3 text-sm text-muted-foreground"
                  aria-live="polite"
                >
                  {mensagemCompartilhamento}
                </p>
              )}
            </>
          )}
        </section>
      )}

      <div
        className="flex min-h-10 flex-wrap items-center justify-between gap-2 rounded-md bg-muted/50 px-3 py-2 text-sm"
        aria-live="polite"
      >
        <span
          className={
            statusSalvamento === "erro" || statusSalvamento === "conflito"
              ? "text-destructive"
              : "text-muted-foreground"
          }
        >
          {statusSalvamento === "salvando" ? (
            <LoaderCircle
              size={15}
              className="mr-2 inline animate-spin"
              aria-hidden="true"
            />
          ) : (
            <Check
              size={15}
              className="mr-2 inline text-emerald-600"
              aria-hidden="true"
            />
          )}
          {statusTexto}
        </span>
        {(statusSalvamento === "erro" || statusSalvamento === "conflito") && (
          <button
            type="button"
            onClick={() =>
              statusSalvamento === "erro"
                ? void flushRef.current()
                : void recarregarVersaoSalva()
            }
            className="inline-flex min-h-10 items-center gap-2 rounded-md border border-border bg-background px-3 text-sm font-medium hover:bg-muted"
          >
            <RefreshCw size={15} aria-hidden="true" />{" "}
            {statusSalvamento === "erro"
              ? "Tentar salvar novamente"
              : "Recarregar dados salvos"}
          </button>
        )}
      </div>

      <div className="relative h-[calc(100vh-250px)] min-h-[640px] overflow-hidden rounded-lg border border-border bg-background">
        {!paginaPronta && (
          <div className="absolute inset-0 z-10 grid place-items-center bg-background/95 p-6 text-center">
            <div>
              <LoaderCircle
                size={26}
                className="mx-auto animate-spin text-primary"
                aria-hidden="true"
              />
              <p className="mt-3 text-sm text-muted-foreground">
                {estadoQuery.isLoading
                  ? "Carregando dados compartilhados…"
                  : "Preparando a calculadora…"}
              </p>
            </div>
          </div>
        )}
        <iframe
          ref={frameRef}
          title="Calculadora compartilhada de tempos e custos"
          src="/api/precificacao/calculadora"
          className="h-full min-h-[640px] w-full border-0"
          onLoad={() => {
            if (estadoQuery.isError) setStatusSalvamento("erro");
            const frameWindow = frameRef.current?.contentWindow as
              JanelaCalculadora | undefined;
            const estado = frameWindow?.__radrasysPrecificacaoGetState?.();
            if (marcarCalculadoraPronta(estado)) return;
            frameWindow?.postMessage(
              { type: "radrasys:precificacao:request-state" },
              window.location.origin
            );
          }}
        />
      </div>
      <div className="sr-only" aria-live="polite">
        {estadoQuery.data?.atualizadoPorNome
          ? `Última atualização por ${estadoQuery.data.atualizadoPorNome}.`
          : ""}
      </div>
    </div>
  );
}
