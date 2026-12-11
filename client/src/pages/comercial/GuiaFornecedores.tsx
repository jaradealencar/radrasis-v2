import { useEffect, useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from "recharts";
import {
  Store, Eye, Users, MousePointerClick, MessageCircle, Plus, Trash2, ExternalLink, Loader2, Phone, RefreshCw,
  CalendarRange, Copy, Megaphone, MapPin, Search, FileText, Send, CheckCircle2, Clock, Building2, Check, XCircle, Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Tabs, TabsList, TabsTrigger, TabsContent,
} from "@/components/ui/tabs";
import {
  Table, TableHeader, TableBody, TableRow, TableHead, TableCell,
} from "@/components/ui/table";
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import ChartTooltip from "@/components/ChartTooltip";
import { CHART_COLORS } from "@/lib/chartColors";
import { fmtDateTime, MESES } from "@/lib/format";
import {
  PRODUTOS_FORNECEDOR_MENU_INICIAL,
  PRODUTOS_FORNECEDOR_PADRAO,
  rotuloAbrangenciaAtendimento,
  rotuloModalidadeAtendimento,
} from "@shared/guia-fornecedores";

// Site público do guia, servido pelo próprio radrasis nesse domínio (client/public/guia/).
const URL_SITE_PUBLICO = "https://www.acheigrafica.com";

const diasEntre = (a: string, b: string) => Math.round((new Date(`${b}T12:00:00`).getTime() - new Date(`${a}T12:00:00`).getTime()) / 86_400_000);
function somaDias(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function isoHoje(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function isoPrimeiroDiaMes(ano: number, mes: number): string {
  return `${ano}-${String(mes).padStart(2, "0")}-01`;
}
function isoUltimoDiaMes(ano: number, mes: number): string {
  const ultimo = new Date(ano, mes, 0).getDate();
  return `${ano}-${String(mes).padStart(2, "0")}-${String(ultimo).padStart(2, "0")}`;
}

/** Substitui os placeholders do template do relatório mensal. */
function montarMensagemRelatorio(template: string, quantidade: number, mes: number, ano: number): string {
  return template
    .replaceAll("{{quantidade}}", String(quantidade))
    .replaceAll("{{mes}}", `${MESES[mes - 1]} de ${ano}`);
}

/** Mesma normalização de DDI usada em formatarLinkWhatsApp no servidor — só para exibir/copiar. */
function numeroComDdi(tel: string): string {
  const digitos = tel.replace(/\D/g, "");
  const numero = digitos.length >= 12 && digitos.startsWith("55") ? digitos : `55${digitos}`;
  return `+${numero}`;
}

function chaveTelefone(tel: string): string {
  return numeroComDdi(tel).replace(/\D/g, "");
}

function StatCard({ icon: Icon, label, value, sub }: { icon: React.ComponentType<{ className?: string }>; label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center gap-2 text-slate-500">
        <Icon className="h-4 w-4" />
        <span className="text-xs font-medium uppercase tracking-wide">{label}</span>
      </div>
      <div className="mt-1 text-2xl font-bold text-slate-800">{value}</div>
      {sub && <div className="text-xs text-slate-400">{sub}</div>}
    </div>
  );
}

export default function GuiaFornecedores() {
  const utils = trpc.useUtils();
  const { data: guia, isLoading: carregandoGuia } = trpc.guiaFornecedores.listarPublico.useQuery();
  const { data: stats, isLoading: carregandoStats } = trpc.guiaFornecedores.getEstatisticas.useQuery();
  const { data: overrides } = trpc.guiaFornecedores.listarOverrides.useQuery();
  const { data: config } = trpc.guiaFornecedores.getConfig.useQuery();
  const markWhatsappReviewed = trpc.guiaFornecedores.markWhatsappReviewed.useMutation({
    onMutate: async variables => {
      await utils.guiaFornecedores.getEstatisticas.cancel();
      const anterior = utils.guiaFornecedores.getEstatisticas.getData();
      utils.guiaFornecedores.getEstatisticas.setData(undefined, atual => atual && ({
        ...atual,
        cliques: atual.cliques.map(item => item.empresaChave === variables.supplierKey
          ? { ...item, whatsappReviewed: true, whatsappReviewedAt: new Date(), whatsappReviewDetail: "Conferido manualmente." }
          : item),
      }));
      return { anterior };
    },
    onError: (erro, _variables, contexto) => {
      if (contexto?.anterior) utils.guiaFornecedores.getEstatisticas.setData(undefined, contexto.anterior);
      toast.error(erro.message);
    },
    onSuccess: () => toast.success("Número marcado como conferido."),
    onSettled: () => utils.guiaFornecedores.getEstatisticas.invalidate(),
  });

  const [mensagem, setMensagem] = useState<string | null>(null);
  const mensagemAtual = mensagem ?? config?.mensagemWhatsapp ?? "";
  const salvarConfig = trpc.guiaFornecedores.salvarConfig.useMutation({
    onSuccess: () => { utils.guiaFornecedores.getConfig.invalidate(); utils.guiaFornecedores.listarPublico.invalidate(); toast.success("Mensagem salva."); },
    onError: e => toast.error(e.message),
  });

  // Estatísticas por período (dia ou mês, o usuário escolhe o intervalo) — padrão: mês corrente.
  const agora = new Date();
  const [periodoInicio, setPeriodoInicio] = useState(() => isoPrimeiroDiaMes(agora.getFullYear(), agora.getMonth() + 1));
  const [periodoFim, setPeriodoFim] = useState(() => isoHoje());
  const { data: statsPeriodo, isLoading: carregandoStatsPeriodo } = trpc.guiaFornecedores.getEstatisticasPeriodo.useQuery({ inicio: periodoInicio, fim: periodoFim });
  function aplicarPreset(preset: "hoje" | "7d" | "mes" | "mesPassado") {
    if (preset === "hoje") { const iso = isoHoje(); setPeriodoInicio(iso); setPeriodoFim(iso); }
    else if (preset === "7d") { setPeriodoFim(isoHoje()); setPeriodoInicio(somaDias(isoHoje(), -6)); }
    else if (preset === "mes") { setPeriodoInicio(isoPrimeiroDiaMes(agora.getFullYear(), agora.getMonth() + 1)); setPeriodoFim(isoHoje()); }
    else {
      const mesAnterior = agora.getMonth() === 0 ? 12 : agora.getMonth();
      const anoAnterior = agora.getMonth() === 0 ? agora.getFullYear() - 1 : agora.getFullYear();
      setPeriodoInicio(isoPrimeiroDiaMes(anoAnterior, mesAnterior));
      setPeriodoFim(isoUltimoDiaMes(anoAnterior, mesAnterior));
    }
  }

  // Relatório mensal para fornecedores (mensagem "esse mês te enviamos X indicações").
  const [relMes, setRelMes] = useState(agora.getMonth() + 1);
  const [relAno, setRelAno] = useState(agora.getFullYear());
  const { data: relatorio, isLoading: carregandoRelatorio } = trpc.guiaFornecedores.getRelatorioMensal.useQuery({ mes: relMes, ano: relAno });
  const { data: statusValidacaoWhatsapp } = trpc.guiaFornecedores.statusValidacaoWhatsapp.useQuery();
  const validarWhatsappMutation = trpc.guiaFornecedores.validarNumerosWhatsapp.useMutation({
    onSuccess: resultado => {
      void utils.guiaFornecedores.getRelatorioMensal.invalidate({ mes: relMes, ano: relAno });
      if (resultado.semWhatsapp > 0) toast.warning(`${resultado.semWhatsapp} numero(s) sem WhatsApp confirmado.`);
      else if (resultado.aviso || resultado.semEvidencia > 0 || resultado.invalidos > 0) toast.info(`${resultado.confirmados} confirmado(s); ${resultado.semEvidencia} sem historico suficiente; ${resultado.invalidos} telefone(s) invalido(s).${resultado.aviso ? ` ${resultado.aviso}` : ""}`);
      else toast.success(`${resultado.confirmados} numero(s) confirmado(s) com WhatsApp.`);
    },
    onError: erro => toast.error(erro.message),
  });
  const atualizarStatusMensagemMutation = trpc.guiaFornecedores.atualizarStatusMensagemRelatorio.useMutation({
    onSuccess: (_data, variaveis) => {
      void utils.guiaFornecedores.getRelatorioMensal.invalidate({ mes: relMes, ano: relAno });
      toast.success(variaveis.mensagemEnviada ? "Mensagem marcada como enviada." : "Mensagem voltou para pendente.");
    },
    onError: erro => toast.error(erro.message),
  });
  const [mensagemRelatorio, setMensagemRelatorio] = useState<string | null>(null);
  const mensagemRelatorioAtual = mensagemRelatorio ?? config?.mensagemRelatorioMensal ?? "";

  function validarTelefonesDoRelatorio() {
    const itens = (relatorio?.itens ?? [])
      .filter((item): item is typeof item & { telefone: string } => !!item.telefone)
      .map(item => ({ empresaChave: item.empresaChave, telefone: item.telefone }));
    if (itens.length === 0) {
      toast.info("Este relatorio nao tem numeros de telefone para validar.");
      return;
    }
    if (itens.length > 100) {
      toast.error("A validacao aceita ate 100 numeros por vez. Filtre outro mes para continuar.");
      return;
    }
    validarWhatsappMutation.mutate({ mes: relMes, ano: relAno, itens });
  }

  // Simulador de busca por CEP (raio 300 km)
  const [cepSimulacao, setCepSimulacao] = useState("");
  const [resultadoCep, setResultadoCep] = useState<any>(null);
  const [carregandoCep, setCarregandoCep] = useState(false);

  async function executarSimulacaoCep() {
    const limpo = cepSimulacao.replace(/\D/g, "");
    if (limpo.length !== 8) {
      toast.error("Digite um CEP válido com 8 números.");
      return;
    }
    setCarregandoCep(true);
    try {
      const res = await utils.client.guiaFornecedores.buscarPorCep.query({ cep: limpo, raioKm: 300 });
      setResultadoCep(res);
      toast.success(`CEP localizado: ${res.cliente.cidade}/${res.cliente.uf}`);
    } catch (e: any) {
      toast.error(e.message || "Erro ao consultar CEP.");
      setResultadoCep(null);
    } finally {
      setCarregandoCep(false);
    }
  }
  async function copiarTexto(texto: string, sucesso: string) {
    try { await navigator.clipboard.writeText(texto); toast.success(sucesso); }
    catch { toast.error("Não foi possível copiar — copie manualmente."); }
  }

  // Telefones: o histórico antigo não tem telefone gravado; o botão percorre o MubiSys em janelas
  // de 7 dias (uma chamada por vez, cada uma leva alguns segundos) e preenche o que faltar.
  const { data: plano } = trpc.guiaFornecedores.planoTelefones.useQuery();
  const completarJanela = trpc.guiaFornecedores.completarTelefonesJanela.useMutation();
  const [rodando, setRodando] = useState(false);
  const [progresso, setProgresso] = useState<{ feitas: number; total: number; rotulo: string; atualizadas: number; falhas: number } | null>(null);
  const pararRef = useRef(false);
  const semWhatsapp = (guia?.estados ?? []).flatMap(e => e.cidades.flatMap(c => c.fornecedores.filter(f => !f.whatsapp).map(f => ({ nome: f.nome, cidade: c.cidade, uf: e.uf }))));
  const pendentesTotal = (plano ?? []).filter(m => m.precisa).reduce((s, m) => s + m.pendentes, 0);

  // Se a API do MubiSys engasgar numa janela de 7 dias, tenta de novo em metades (menos carga
  // por chamada) até chegar a 1 dia.
  async function tentarJanela(di: string, df: string): Promise<{ ok: boolean; atualizadas: number }> {
    if (pararRef.current) return { ok: true, atualizadas: 0 };
    try {
      return { ok: true, atualizadas: (await completarJanela.mutateAsync({ di, df })).atualizadas };
    } catch {
      const span = diasEntre(di, df);
      if (span < 1) return { ok: false, atualizadas: 0 };
      const meio = somaDias(di, Math.floor(span / 2));
      const a = await tentarJanela(di, meio);
      const b = await tentarJanela(somaDias(meio, 1), df);
      return { ok: a.ok && b.ok, atualizadas: a.atualizadas + b.atualizadas };
    }
  }

  async function completarTelefones() {
    const janelas = (plano ?? []).filter(m => m.precisa)
      .flatMap(m => m.janelas.map(j => ({ ...j, rotulo: `${String(m.mes).padStart(2, "0")}/${m.ano}` })));
    if (janelas.length === 0) { toast.info("O histórico já está completo — o que sobrou a MubiSys não tem."); return; }

    pararRef.current = false;
    setRodando(true);
    let proxima = 0, feitas = 0, atualizadas = 0, falhas = 0, falhasSeguidas = 0;
    // 2 janelas por vez: dobra o ritmo sem sobrecarregar a API (rajadas de 5 causaram timeouts).
    const trabalhador = async () => {
      while (!pararRef.current && falhasSeguidas < 3) {
        const j = janelas[proxima++];
        if (!j) return;
        setProgresso({ feitas, total: janelas.length, rotulo: j.rotulo, atualizadas, falhas });
        const r = await tentarJanela(j.di, j.df);
        atualizadas += r.atualizadas;
        feitas++;
        if (r.ok) falhasSeguidas = 0; else { falhas++; falhasSeguidas++; }
        setProgresso({ feitas, total: janelas.length, rotulo: j.rotulo, atualizadas, falhas });
      }
    };
    await Promise.all([trabalhador(), trabalhador()]);
    setProgresso({ feitas, total: janelas.length, rotulo: "", atualizadas, falhas });
    setRodando(false);
    utils.guiaFornecedores.planoTelefones.invalidate();
    utils.guiaFornecedores.listarPublico.invalidate();
    if (falhasSeguidas >= 3) toast.error(`O MubiSys parou de responder (${atualizadas} telefone(s) preenchido(s) até aqui). Tente de novo em alguns minutos — retoma de onde parou.`);
    else if (falhas > 0) toast.warning(`${atualizadas} telefone(s) preenchido(s); ${falhas} trecho(s) sem resposta do MubiSys — clique de novo para retomar.`);
    else toast.success(`${atualizadas} telefone(s) preenchido(s).`);
  }

  // Ao abrir a aba, se há fornecedor sem WhatsApp e o histórico ainda tem O.S. sem telefone,
  // começa sozinho (uma vez por visita à tela; "Parar" interrompe, o botão retoma).
  const iniciouAutomatico = useRef(false);
  useEffect(() => {
    if (iniciouAutomatico.current || rodando || !plano || carregandoGuia) return;
    if (semWhatsapp.length === 0 || !plano.some(m => m.precisa)) return;
    iniciouAutomatico.current = true;
    void completarTelefones();
  }, [plano, carregandoGuia, semWhatsapp.length]);

  const [novoOverride, setNovoOverride] = useState<{ empresa: string; acao: "incluir" | "excluir"; telefone: string; cidade: string; estado: string; destaqueForcado: boolean } | null>(null);
  const salvarOverride = trpc.guiaFornecedores.salvarOverride.useMutation({
    onSuccess: () => { utils.guiaFornecedores.listarOverrides.invalidate(); utils.guiaFornecedores.listarPublico.invalidate(); setNovoOverride(null); toast.success("Ajuste salvo."); },
    onError: e => toast.error(e.message),
  });
  const [removendoId, setRemovendoId] = useState<number | null>(null);
  const removerOverride = trpc.guiaFornecedores.removerOverride.useMutation({
    onSuccess: () => { utils.guiaFornecedores.listarOverrides.invalidate(); utils.guiaFornecedores.listarPublico.invalidate(); setRemovendoId(null); toast.success("Ajuste removido."); },
    onError: e => toast.error(e.message),
  });

  // ─── Questionários de Fornecedores Parceiros ──────────────────────────
  const { data: qData, isLoading: carregandoQ } = trpc.guiaFornecedores.listarQuestionarios.useQuery();
  const atualizarDadosCadastroMutation = trpc.guiaFornecedores.atualizarDadosCadastroMubisys.useMutation();
  const [atualizandoDadosMubisys, setAtualizandoDadosMubisys] = useState(false);
  const [progressoDadosMubisys, setProgressoDadosMubisys] = useState<string | null>(null);
  const [filtroStatusQ, setFiltroStatusQ] = useState<"todos" | "nao-preenchido" | "pendente" | "enviado" | "preenchido">("todos");
  const [buscaQ, setBuscaQ] = useState("");
  const [editandoQ, setEditandoQ] = useState<any | null>(null);
  const [novoOutroItemModal, setNovoOutroItemModal] = useState("");
  const [menuProdutosModalExpandido, setMenuProdutosModalExpandido] = useState(false);
  const [campoOutroProdutoModalAberto, setCampoOutroProdutoModalAberto] = useState(false);

  const marcarEnviadoMutation = trpc.guiaFornecedores.marcarQuestionarioEnviado.useMutation({
    onSuccess: () => {
      utils.guiaFornecedores.listarQuestionarios.invalidate();
    },
    onError: e => toast.error(e.message),
  });

  const salvarAdminQMutation = trpc.guiaFornecedores.salvarQuestionarioAdmin.useMutation({
    onSuccess: () => {
      utils.guiaFornecedores.listarQuestionarios.invalidate();
      utils.guiaFornecedores.listarPublico.invalidate();
      setEditandoQ(null);
      toast.success("Perfil do parceiro atualizado com sucesso.");
    },
    onError: e => toast.error(e.message),
  });

  const uploadLogoAdminMutation = trpc.guiaFornecedores.uploadLogoPublico.useMutation({
    onSuccess: (resultado, variaveis) => {
      utils.guiaFornecedores.listarQuestionarios.invalidate();
      utils.guiaFornecedores.listarPublico.invalidate();
      setEditandoQ((atual: any) => atual?.token === variaveis.token ? { ...atual, logoUrl: resultado.logoUrl } : atual);
      toast.success("Logo enviada com sucesso.");
    },
  });

  async function enviarLogoDoPerfil(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const arquivo = input.files?.[0];
    input.value = "";
    if (!arquivo || !editandoQ) return;

    const tiposAceitos = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];
    if (!tiposAceitos.includes(arquivo.type)) {
      toast.error("Selecione uma imagem PNG, JPG, WEBP ou SVG.");
      return;
    }
    if (arquivo.size > 5 * 1024 * 1024) {
      toast.error("A logo deve ter no máximo 5 MB.");
      return;
    }

    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = () => reject(new Error("Não foi possível ler o arquivo selecionado."));
        reader.readAsDataURL(arquivo);
      });
      await uploadLogoAdminMutation.mutateAsync({
        token: editandoQ.token,
        base64,
        contentType: arquivo.type,
        nomeArquivo: arquivo.name,
      });
    } catch (erro: any) {
      toast.error(erro?.message || "Não foi possível enviar a logo.");
    }
  }

  function gerarLinkQuestionario(token: string) {
    const origin = window.location.origin;
    return `${origin}/fornecedor/${token}`;
  }

  function gerarMensagemWhatsAppQuestionario(empresaNome: string, token: string) {
    const link = gerarLinkQuestionario(token);
    return (
      `Olá, equipe da *${empresaNome}*! Tudo bem? 🙌\n\n` +
      `Aqui é da equipe da *Letreiros Express*.\n\n` +
      `Estamos atualizando o nosso *Guia de Fornecedores parceiros*, que indicamos diariamente para clientes finais de todo o Brasil.\n\n` +
      `Gostaríamos de completar o perfil da sua empresa com logo, cidade de atendimento, alcance (cidade, raio de 300 km, estado ou Brasil), se oferece instalação e os produtos/serviços que fornece.\n\n` +
      `Leva menos de 1 minuto para preencher no link exclusivo abaixo:\n` +
      `👉 ${link}\n\n` +
      `Assim que preencher, seu perfil já entra em destaque para clientes que buscarem parceiros na sua região!`
    );
  }

  function enviarConviteWhatsApp(parceiro: any) {
    const texto = gerarMensagemWhatsAppQuestionario(parceiro.empresaNome, parceiro.token);
    copiarTexto(texto, "Mensagem e link exclusivo copiados!");
    if (parceiro.telefone) {
      const urlWhats = `https://wa.me/${numeroComDdi(parceiro.telefone).replace(/\+/g, "")}?text=${encodeURIComponent(texto)}`;
      window.open(urlWhats, "_blank", "noopener,noreferrer");
    }
    marcarEnviadoMutation.mutate({ empresaChave: parceiro.empresaChave });
  }

  async function atualizarDadosPeloMubiSys() {
    if (atualizandoDadosMubisys) return;
    setAtualizandoDadosMubisys(true);
    setProgressoDadosMubisys("Conectando ao cadastro do MubiSys…");
    let pagina = 1;
    let paginasSincronizadas = 0;
    let concluido = false;

    try {
      for (let chamadas = 0; chamadas < 100; chamadas++) {
        const lote = await atualizarDadosCadastroMutation.mutateAsync({ pagina });
        paginasSincronizadas += lote.paginasProcessadas;
        if (lote.proximaPagina === null) {
          concluido = true;
          await Promise.all([
            utils.guiaFornecedores.listarQuestionarios.invalidate(),
            utils.guiaFornecedores.listarPublico.invalidate(),
            utils.guiaFornecedores.buscarPorCep.invalidate(),
            utils.guiaFornecedores.getRelatorioMensal.invalidate({ mes: relMes, ano: relAno }),
          ]);
          const atualizados = lote.telefonesAtualizados ?? 0;
          const cadastrosComDados = lote.fornecedoresComDadosCadastrais ?? 0;
          const semCorrespondencia = lote.fornecedoresSemCorrespondencia ?? 0;
          const semTelefoneValido = lote.fornecedoresSemTelefoneValido ?? 0;
          const resumo = [
            `${cadastrosComDados} parceiro(s) com dados cadastrais sincronizados`,
            `${atualizados} telefone(s) atualizado(s)`,
          ];
          if (semTelefoneValido > 0) resumo.push(`${semTelefoneValido} sem telefone válido; o número anterior foi preservado`);
          if (semCorrespondencia > 0) resumo.push(`${semCorrespondencia} sem correspondência por nome no MubiSys`);
          toast.success(`${resumo.join(". ")}.`);
          break;
        }
        pagina = lote.proximaPagina;
        setProgressoDadosMubisys(`Cadastro sincronizado: ${paginasSincronizadas} de ${lote.ultimaPagina} páginas.`);
      }
      if (!concluido) throw new Error("A atualização excedeu o limite de lotes. Tente novamente.");
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível atualizar os dados do MubiSys.");
    } finally {
      setAtualizandoDadosMubisys(false);
      setProgressoDadosMubisys(null);
    }
  }

  // Filtragem da tabela de questionários
  const parceirosFiltrados = (qData?.lista ?? []).filter(p => {
    if (filtroStatusQ === "nao-preenchido" && p.status === "preenchido") return false;
    if (filtroStatusQ !== "todos" && filtroStatusQ !== "nao-preenchido" && p.status !== filtroStatusQ) return false;
    if (buscaQ.trim()) {
      const termo = buscaQ.toLowerCase().trim();
      const bateNome = p.empresaNome.toLowerCase().includes(termo);
      const bateCidade = (p.cidade || "").toLowerCase().includes(termo);
      const bateEstado = (p.estado || "").toLowerCase().includes(termo);
      if (!bateNome && !bateCidade && !bateEstado) return false;
    }
    return true;
  });

  return (
    <div className="mx-auto max-w-[1100px] space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Store className="h-5 w-5 text-blue-700" />
          <div>
            <h1 className="text-xl font-bold text-slate-800">Guia de Fornecedores</h1>
            <p className="text-sm text-slate-500">
              Página pública (sem login) que indica ao consumidor final os clientes ativos da Letreiros Express, por estado e cidade.
            </p>
          </div>
        </div>
        {URL_SITE_PUBLICO ? (
          <a href={URL_SITE_PUBLICO} target="_blank" rel="noopener noreferrer">
            <Button variant="outline" size="sm" className="gap-1.5"><ExternalLink className="h-3.5 w-3.5" /> Abrir site público</Button>
          </a>
        ) : (
          <Badge variant="outline" className="text-amber-600 border-amber-300">Site público ainda não publicado</Badge>
        )}
      </div>

      {/* Estatísticas */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard icon={Store} label="No guia agora" value={carregandoGuia ? "…" : String(guia?.totalFornecedores ?? 0)} sub={`${guia?.estados.length ?? 0} estados`} />
        <StatCard icon={Eye} label="Visitas (30 dias)" value={carregandoStats ? "…" : String(stats?.visitasTotais ?? 0)} />
        <StatCard icon={Users} label="Visitantes únicos" value={carregandoStats ? "…" : String(stats?.visitantesUnicos ?? 0)} sub="últimos 30 dias" />
        <StatCard icon={MousePointerClick} label="Cliques no WhatsApp" value={carregandoStats ? "…" : String(stats?.cliques.reduce((s, c) => s + c.cliques, 0) ?? 0)} sub="desde o início" />
      </div>

      <p className="text-xs text-slate-400">
        Regra automática: entra quem teve 2+ O.S. válidas nos últimos 12 meses (rolante) e comprou há no máximo 4 meses;
        sai sozinho assim que passar dos 4 meses sem comprar. Os ajustes abaixo funcionam por cima dessa regra.
      </p>

      {/* Navegação Principal por Abas */}
      <Tabs defaultValue="questionarios" className="space-y-4">
        <div className="border-b border-slate-200 pb-2">
          <TabsList className="bg-slate-100 p-1">
            <TabsTrigger value="questionarios" className="text-xs font-semibold gap-1.5 data-[state=active]:bg-white data-[state=active]:text-blue-700 data-[state=active]:shadow-xs">
              <FileText className="h-3.5 w-3.5" /> Questionários & Perfis
              {qData && (
                <Badge variant="secondary" className="ml-1 bg-blue-50 px-1.5 py-0 text-[10px] text-blue-700 font-bold border border-blue-200">
                  {qData.metricas.preenchidos}/{qData.metricas.total}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="visao-geral" className="text-xs font-semibold gap-1.5 data-[state=active]:bg-white data-[state=active]:text-blue-700 data-[state=active]:shadow-xs">
              <Store className="h-3.5 w-3.5" /> Visão Geral & Métricas
            </TabsTrigger>
            <TabsTrigger value="cep-simulador" className="text-xs font-semibold gap-1.5 data-[state=active]:bg-white data-[state=active]:text-blue-700 data-[state=active]:shadow-xs">
              <MapPin className="h-3.5 w-3.5" /> Busca por CEP (300 km)
            </TabsTrigger>
            <TabsTrigger value="config-ajustes" className="text-xs font-semibold gap-1.5 data-[state=active]:bg-white data-[state=active]:text-blue-700 data-[state=active]:shadow-xs">
              <Plus className="h-3.5 w-3.5" /> Ajustes & Telefones
            </TabsTrigger>
          </TabsList>
        </div>

        {/* ─── ABA 1: QUESTIONÁRIOS DOS PARCEIROS ─────────────────────────────── */}
        <TabsContent value="questionarios" className="space-y-4">
          {/* KPIs de Adesão ao Questionário */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <StatCard icon={Store} label="Total de Parceiros" value={carregandoQ ? "…" : String(qData?.metricas.total ?? 0)} />
            <StatCard icon={Send} label="Convites Enviados" value={carregandoQ ? "…" : String(qData?.metricas.enviados ?? 0)} />
            <StatCard icon={CheckCircle2} label="Perfis Preenchidos" value={carregandoQ ? "…" : String(qData?.metricas.preenchidos ?? 0)} />
            <StatCard icon={Clock} label="Não preenchidos" value={carregandoQ ? "…" : String(Math.max(0, (qData?.metricas.total ?? 0) - (qData?.metricas.preenchidos ?? 0)))} sub="inclui convites enviados" />
            <StatCard icon={Users} label="Taxa de Adesão" value={carregandoQ ? "…" : `${qData?.metricas.taxaAdesaoPct ?? 0}%`} sub="preenchidos / total" />
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-800">
                  Questionário para Enriquecimento dos Parceiros
                </h2>
                <p className="text-xs text-slate-500">
                  Envie o questionário via WhatsApp para completar <strong>logo, cidade e alcance de atendimento</strong>, modalidade <strong>com ou sem instalação</strong> e produtos/serviços.
                </p>
              </div>

              {/* Filtros */}
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  placeholder="Filtrar por nome ou cidade..."
                  value={buscaQ}
                  onChange={e => setBuscaQ(e.target.value)}
                  className="h-8 w-48 text-xs"
                />
                <Select value={filtroStatusQ} onValueChange={(v: any) => setFiltroStatusQ(v)}>
                  <SelectTrigger className="h-8 w-[140px] text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">Todos ({qData?.metricas.total ?? 0})</SelectItem>
                    <SelectItem value="preenchido">Preenchidos ({qData?.metricas.preenchidos ?? 0})</SelectItem>
                    <SelectItem value="nao-preenchido">Não preenchidos ({Math.max(0, (qData?.metricas.total ?? 0) - (qData?.metricas.preenchidos ?? 0))})</SelectItem>
                    <SelectItem value="enviado">Enviados ({qData?.metricas.enviados ?? 0})</SelectItem>
                    <SelectItem value="pendente">Pendentes ({qData?.metricas.pendentes ?? 0})</SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 gap-1.5 text-xs"
                  disabled={atualizandoDadosMubisys}
                  aria-busy={atualizandoDadosMubisys}
                  onClick={atualizarDadosPeloMubiSys}
                  title="Sincroniza telefone, razão social, CNPJ, e-mail e endereço do cadastro do MubiSys."
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${atualizandoDadosMubisys ? "animate-spin" : ""}`} />
                  {atualizandoDadosMubisys ? "Sincronizando cadastro…" : "Atualizar cadastro MubiSys"}
                </Button>
              </div>
            </div>
            {progressoDadosMubisys && (
              <p className="-mt-2 mb-3 text-xs text-blue-700" role="status">{progressoDadosMubisys}</p>
            )}

            {carregandoQ ? (
              <div className="flex items-center justify-center py-12 text-slate-400">
                <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
              </div>
            ) : parceirosFiltrados.length === 0 ? (
              <Empty><EmptyHeader><EmptyTitle>Nenhum parceiro encontrado para este filtro.</EmptyTitle></EmptyHeader></Empty>
            ) : (
              <div className="w-full min-w-0 overflow-hidden">
                <Table
                  containerClassName="overflow-x-hidden"
                  className="w-full table-fixed text-[11px]"
                  style={{ width: "100%", tableLayout: "fixed" }}
                >
                  <colgroup>
                    <col style={{ width: "4%" }} />
                    <col style={{ width: "18%" }} />
                    <col style={{ width: "12%" }} />
                    <col style={{ width: "13%" }} />
                    <col style={{ width: "13%" }} />
                    <col style={{ width: "13%" }} />
                    <col style={{ width: "15%" }} />
                    <col style={{ width: "12%" }} />
                  </colgroup>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="px-1 py-2 whitespace-normal">Logo</TableHead>
                      <TableHead className="px-1 py-2 whitespace-normal">Empresa</TableHead>
                      <TableHead className="px-1 py-2 whitespace-normal">Localização</TableHead>
                      <TableHead className="px-1 py-2 whitespace-normal">Último vendedor</TableHead>
                      <TableHead className="px-1 py-2 whitespace-normal">Convite / status</TableHead>
                      <TableHead className="px-1 py-2 whitespace-normal">Cobertura</TableHead>
                      <TableHead className="px-1 py-2 whitespace-normal">Produtos que Fabrica</TableHead>
                      <TableHead className="px-1 py-2 whitespace-normal text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {parceirosFiltrados.map((p) => {
                      const link = gerarLinkQuestionario(p.token);
                      return (
                        <TableRow key={p.empresaChave}>
                          <TableCell className="min-w-0 whitespace-normal px-1 py-2">
                            {p.logoUrl ? (
                              <img
                                src={p.logoUrl}
                                alt={p.empresaNome}
                                className="h-8 w-8 rounded-md border border-slate-200 object-contain p-0.5"
                              />
                            ) : (
                              <div className="flex h-8 w-8 items-center justify-center rounded-md border border-dashed border-slate-300 bg-slate-50 text-[10px] font-bold text-slate-400">
                                {p.empresaNome.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                          </TableCell>

                          <TableCell className="min-w-0 break-words whitespace-normal px-1 py-2 font-medium text-slate-800">
                            <div className="break-words">{p.empresaNome}</div>
                            {p.telefone && (
                              <div className="text-[11px] text-slate-400">{numeroComDdi(p.telefone)}</div>
                            )}
                          </TableCell>

                          <TableCell className="min-w-0 break-words whitespace-normal px-1 py-2 text-slate-500">
                            {p.cidade ? `${p.cidade} / ${p.estado}` : "—"}
                          </TableCell>

                          <TableCell
                            className="min-w-0 px-1 py-2 text-slate-600"
                            title={p.ultimoVendedor
                              ? `Último vendedor em O.S. válida: ${p.ultimoVendedor}`
                              : "Nenhum vendedor identificado nas O.S. válidas"}
                          >
                            {p.ultimoVendedor
                              ? <span className="block truncate">{p.ultimoVendedor}</span>
                              : <span className="text-slate-400">Não identificado</span>}
                          </TableCell>

                          <TableCell className="min-w-0 whitespace-normal px-1 py-2">
                            <div className="flex flex-wrap items-center gap-1">
                              <Checkbox
                                checked={p.status !== "pendente"}
                                disabled={p.status === "preenchido" || marcarEnviadoMutation.isPending}
                                aria-label={p.status === "preenchido"
                                  ? `Questionário preenchido; convite enviado para ${p.empresaNome}`
                                  : `${p.status === "pendente" ? "Marcar" : "Desmarcar"} convite enviado para ${p.empresaNome}`}
                                title={p.status === "preenchido"
                                  ? "Questionário respondido"
                                  : p.status === "enviado"
                                    ? "Clique para desmarcar o convite enviado"
                                    : "Clique para marcar o convite como enviado"}
                                onCheckedChange={marcado => marcarEnviadoMutation.mutate({
                                  empresaChave: p.empresaChave,
                                  enviado: marcado === true,
                                })}
                              />
                              {p.status === "preenchido" ? (
                                <Badge variant="outline" className="gap-1 border-emerald-300 bg-emerald-50 text-emerald-800">
                                  <CheckCircle2 className="h-3 w-3 text-emerald-600" /> Preenchido
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="gap-1 border-amber-300 bg-amber-50 text-amber-800">
                                  <Clock className="h-3 w-3" /> Não preenchido
                                </Badge>
                              )}
                              <span className="w-full pl-6 text-[10px] text-slate-400">
                                {p.status === "pendente" ? "Convite não enviado" : "Convite enviado"}
                              </span>
                            </div>
                          </TableCell>

                          <TableCell className="min-w-0 whitespace-normal px-1 py-2">
                            <>
                              <Badge
                                variant="outline"
                                className={`max-w-full whitespace-normal break-words text-left leading-tight ${p.abrangenciaAtendimento === "brasil" ? "border-violet-300 text-violet-700" : "border-green-300 text-green-700"}`}
                              >
                                {rotuloAbrangenciaAtendimento(p.abrangenciaAtendimento, p.estado)}
                              </Badge>
                              {rotuloModalidadeAtendimento(p.modalidadeAtendimento) && (
                                <div className="mt-1 text-[10px] text-slate-500">{rotuloModalidadeAtendimento(p.modalidadeAtendimento)}</div>
                              )}
                            </>
                          </TableCell>

                          <TableCell className="min-w-0 max-w-[260px] break-words whitespace-normal px-1 py-2">
                            {p.produtos.length > 0 || (p.outrosProdutos && p.outrosProdutos.length > 0) ? (
                              <div className="flex min-w-0 flex-wrap gap-1">
                                {p.produtos.map(prod => (
                                  <span key={prod} className="break-words rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                    {prod}
                                  </span>
                                ))}
                                {p.outrosProdutos?.map(op => (
                                  <span key={op} className="break-words rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                                    {op}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="text-slate-400 italic text-[11px]">Nenhum cadastrado</span>
                            )}
                          </TableCell>

                          <TableCell className="min-w-0 whitespace-normal px-1 py-2 text-right">
                            <div className="flex flex-wrap items-center justify-end gap-1">
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 gap-1 px-1.5 text-[10px] text-emerald-700 border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800"
                                onClick={() => enviarConviteWhatsApp(p)}
                                title="Enviar convite com link pelo WhatsApp"
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                                <span>WhatsApp</span>
                              </Button>

                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 gap-1 px-1.5 text-[10px] text-blue-700 hover:bg-blue-50"
                                onClick={() => copiarTexto(link, "Link do questionário copiado!")}
                                title="Copiar link exclusivo do questionário"
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </Button>

                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 px-1.5 text-[10px] text-slate-600 hover:bg-slate-100"
                                onClick={() => {
                                  setMenuProdutosModalExpandido(p.produtos.some((produto) =>
                                    PRODUTOS_FORNECEDOR_PADRAO
                                      .slice(PRODUTOS_FORNECEDOR_MENU_INICIAL)
                                      .some((opcao) => opcao.label === produto)
                                  ));
                                  setCampoOutroProdutoModalAberto((p.outrosProdutos ?? []).length > 0);
                                  setEditandoQ({
                                    ...p,
                                    raioAtendimentoKm: p.raioAtendimentoKm == null ? "" : String(p.raioAtendimentoKm),
                                    produtos: [...p.produtos],
                                    outrosProdutos: [...(p.outrosProdutos ?? [])],
                                  });
                                }}
                                title="Visualizar ou editar dados do questionário"
                              >
                                Ver / Editar
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
        </TabsContent>

        {/* ─── ABA 2: VISÃO GERAL & MÉTRICAS ───────────────────────────────────── */}
        <TabsContent value="visao-geral" className="space-y-4">
          {/* Estatísticas por período (dia ou mês) + indicações por estado */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarRange className="h-4 w-4 text-blue-700" />
            <h2 className="text-sm font-semibold text-slate-700">Estatísticas por período</h2>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => aplicarPreset("hoje")}>Hoje</Button>
            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => aplicarPreset("7d")}>7 dias</Button>
            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => aplicarPreset("mes")}>Este mês</Button>
            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => aplicarPreset("mesPassado")}>Mês passado</Button>
            <Input type="date" value={periodoInicio} max={periodoFim} onChange={e => setPeriodoInicio(e.target.value)} className="h-7 w-[138px] text-xs" />
            <span className="text-xs text-slate-400">até</span>
            <Input type="date" value={periodoFim} min={periodoInicio} onChange={e => setPeriodoFim(e.target.value)} className="h-7 w-[138px] text-xs" />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <StatCard icon={Eye} label="Visitas" value={carregandoStatsPeriodo ? "…" : String(statsPeriodo?.visitasTotais ?? 0)} />
          <StatCard icon={Users} label="Visitantes únicos" value={carregandoStatsPeriodo ? "…" : String(statsPeriodo?.visitantesUnicos ?? 0)} />
          <StatCard icon={MousePointerClick} label="Cliques no WhatsApp" value={carregandoStatsPeriodo ? "…" : String(statsPeriodo?.cliquesTotais ?? 0)} />
        </div>
        <p className="mt-2 text-[11px] text-slate-400">
          Os cliques anteriores a 26/09/2026 não tinham data registrada: o total do período está certo, mas a divisão por dia deles é aproximada.
        </p>

        <div className="mt-4">
          <h3 className="mb-2 text-xs font-semibold text-slate-600">Indicações por estado no período</h3>
          {!statsPeriodo || statsPeriodo.porEstado.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-400">Sem cliques registrados nesse período.</p>
          ) : (
            <ResponsiveContainer width="100%" height={Math.max(90, statsPeriodo.porEstado.slice(0, 15).length * 28)}>
              <BarChart data={statsPeriodo.porEstado.slice(0, 15)} layout="vertical" margin={{ left: 10, right: 20 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" allowDecimals={false} fontSize={12} />
                <YAxis type="category" dataKey="uf" width={40} fontSize={12} />
                <Tooltip content={<ChartTooltip />} />
                <Bar dataKey="cliques" name="Cliques" fill={CHART_COLORS[0]} radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        {statsPeriodo && statsPeriodo.porFornecedor.length > 0 && (
          <div className="mt-4">
            <h3 className="mb-2 text-xs font-semibold text-slate-600">Cliques por fornecedor no período</h3>
            <Table className="text-xs">
              <TableHeader>
                <TableRow>
                  <TableHead>Empresa</TableHead>
                  <TableHead className="text-right">Cliques</TableHead>
                  <TableHead>No guia agora?</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {statsPeriodo.porFornecedor.map((c, i) => (
                  <TableRow key={i}>
                    <TableCell className="font-medium">{c.empresaNome}</TableCell>
                    <TableCell className="text-right font-mono">{c.cliques}</TableCell>
                    <TableCell>
                      {c.ativoNoGuia
                        ? <Badge variant="outline" className="border-green-300 text-green-700">Sim</Badge>
                        : <Badge variant="outline" className="border-slate-300 text-slate-500">Não</Badge>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      {/* Telefones do WhatsApp */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Phone className="h-4 w-4 text-green-600" />
            <h2 className="text-sm font-semibold text-slate-700">Telefones do WhatsApp</h2>
          </div>
          {rodando ? (
            <Button size="sm" variant="outline" onClick={() => { pararRef.current = true; }}>Parar</Button>
          ) : (
            <Button size="sm" className="gap-1.5" disabled={!plano} onClick={completarTelefones}>
              <RefreshCw className="h-3.5 w-3.5" /> Completar telefones do histórico
            </Button>
          )}
        </div>
        <p className="text-xs text-slate-500">
          {carregandoGuia ? "Carregando…" : semWhatsapp.length === 0
            ? "Todos os fornecedores do guia têm botão de WhatsApp."
            : `${semWhatsapp.length} de ${guia?.totalFornecedores ?? 0} fornecedores estão sem botão de WhatsApp.`}
          {plano && (pendentesTotal > 0
            ? ` ${pendentesTotal} O.S. dos últimos 24 meses ainda sem telefone gravado — a busca começa sozinha ao abrir esta tela (pode levar alguns minutos).`
            : " Histórico de telefones completo (as poucas O.S. sem número não têm contato na MubiSys).")}
        </p>

        {progresso && (
          <div className="mt-3 space-y-1">
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div className="h-full bg-green-500 transition-all" style={{ width: `${Math.round((progresso.feitas / Math.max(progresso.total, 1)) * 100)}%` }} />
            </div>
            <p className="text-xs text-slate-500">
              {rodando ? `Buscando ${progresso.rotulo}… ` : "Concluído. "}
              {progresso.feitas} de {progresso.total} trechos · {progresso.atualizadas} telefone(s) preenchido(s)
              {progresso.falhas > 0 && ` · ${progresso.falhas} sem resposta`}
            </p>
          </div>
        )}

        {semWhatsapp.length > 0 && (
          <div className="mt-3 max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-100">
            {semWhatsapp.map(f => (
              <div key={`${f.uf}-${f.cidade}-${f.nome}`} className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs">
                <span className="truncate"><span className="font-medium text-slate-700">{f.nome}</span> <span className="text-slate-400">· {f.cidade}/{f.uf}</span></span>
                <Button size="sm" variant="ghost" className="h-7 shrink-0 text-blue-700 hover:bg-blue-50"
                  onClick={() => setNovoOverride({ empresa: f.nome, acao: "incluir", telefone: "", cidade: f.cidade, estado: f.uf, destaqueForcado: false })}>
                  Cadastrar telefone
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Mensagem padrão do WhatsApp */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-2 flex items-center gap-2">
          <MessageCircle className="h-4 w-4 text-green-600" />
          <h2 className="text-sm font-semibold text-slate-700">Mensagem padrão do botão de WhatsApp</h2>
        </div>
        <p className="mb-2 text-xs text-slate-400">
          Já vai digitada quando o consumidor clica em qualquer fornecedor. <code>*negrito*</code> é a formatação do próprio WhatsApp.
        </p>
        <Textarea value={mensagemAtual} onChange={e => setMensagem(e.target.value)} rows={3} className="text-sm" />
        <div className="mt-2 flex justify-end">
          <Button
            size="sm"
            disabled={!mensagem || mensagem === config?.mensagemWhatsapp || salvarConfig.isPending}
            onClick={() => mensagem && salvarConfig.mutate({ mensagemWhatsapp: mensagem })}
          >
            {salvarConfig.isPending ? "Salvando..." : "Salvar mensagem"}
          </Button>
        </div>
      </div>

      {/* Ajustes manuais */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-700">Ajustes manuais</h2>
          <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setNovoOverride({ empresa: "", acao: "excluir", telefone: "", cidade: "", estado: "", destaqueForcado: false })}>
            <Plus className="h-3.5 w-3.5" /> Novo ajuste
          </Button>
        </div>
        {!overrides || overrides.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-400">Nenhum ajuste manual — a lista está 100% automática.</p>
        ) : (
          <Table className="text-xs">
            <TableHeader>
              <TableRow>
                <TableHead>Empresa</TableHead>
                <TableHead>Ação</TableHead>
                <TableHead>Dados manuais</TableHead>
                <TableHead>Por</TableHead>
                <TableHead className="text-right">-</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {overrides.map((o: any) => (
                <TableRow key={o.id}>
                  <TableCell className="font-medium">{o.empresaNome}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      <Badge variant="outline" className={o.acao === "incluir" ? "border-green-300 text-green-700" : "border-red-300 text-red-700"}>
                        {o.acao === "incluir" ? "Forçar inclusão" : "Excluir da lista"}
                      </Badge>
                      {o.destaqueForcado && (
                        <Badge variant="outline" className="border-amber-300 text-amber-700">🏆 Mais procurada</Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-slate-500">{[o.telefone, o.cidade, o.estado].filter(Boolean).join(" · ") || "—"}</TableCell>
                  <TableCell className="text-slate-500">{o.usuarioNome ?? "—"}</TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" variant="ghost" className="h-7 gap-1 text-red-600 hover:bg-red-50" onClick={() => setRemovendoId(o.id)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>

      {/* Ranking de cliques */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-700">Cliques no WhatsApp por fornecedor</h2>
            <p className="mt-1 text-xs text-slate-500">
              {stats?.cliques.filter(item => item.whatsappUrl && !item.whatsappReviewed).length ?? 0} número(s) pendente(s) de conferência
              {" · "}
              {stats?.cliques.filter(item => !item.whatsappUrl).length ?? 0} sem número válido
            </p>
          </div>
          <p className="text-[11px] text-slate-500">A conferência acompanha o número cadastrado; se ele mudar, volta a pendente.</p>
        </div>
        {carregandoStats ? (
          <div className="flex items-center justify-center py-8 text-slate-400"><Loader2 className="h-5 w-5 animate-spin" /></div>
        ) : !stats || stats.cliques.length === 0 ? (
          <Empty><EmptyHeader><EmptyTitle>Ainda sem cliques registrados.</EmptyTitle></EmptyHeader></Empty>
        ) : (
          <Table className="text-xs">
            <TableHeader>
              <TableRow>
                <TableHead>Empresa</TableHead>
                <TableHead className="text-right">Cliques</TableHead>
                <TableHead>Último clique</TableHead>
                <TableHead>No guia agora?</TableHead>
                <TableHead>WhatsApp</TableHead>
                <TableHead>Conferência</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {stats.cliques.map(c => (
                <TableRow key={c.empresaChave}>
                  <TableCell className="font-medium">{c.empresaNome}</TableCell>
                  <TableCell className="text-right font-mono">{c.cliques}</TableCell>
                  <TableCell className="text-slate-500">{c.ultimoCliqueEm ? new Date(c.ultimoCliqueEm).toLocaleString("pt-BR") : "—"}</TableCell>
                  <TableCell>
                    {c.ativoNoGuia
                      ? <Badge variant="outline" className="border-green-300 text-green-700">Sim</Badge>
                      : <Badge variant="outline" className="border-slate-300 text-slate-500">Não</Badge>}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {c.whatsappPhone
                        ? <span className="font-mono text-slate-600">{numeroComDdi(c.whatsappPhone)}</span>
                        : <span className="text-slate-400">Sem telefone no cadastro</span>}
                      {c.whatsappUrl && (
                        <Button asChild size="sm" variant="outline" className="h-7 gap-1 px-2 text-green-700 hover:bg-green-50">
                          <a href={c.whatsappUrl} target="_blank" rel="noopener noreferrer" aria-label={`Abrir WhatsApp para ${c.empresaNome}`}>
                            <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
                          </a>
                        </Button>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    {c.whatsappUrl ? (() => {
                      const isPending = markWhatsappReviewed.isPending
                        && markWhatsappReviewed.variables?.supplierKey === c.empresaChave;
                      const title = c.whatsappReviewed
                        ? [c.whatsappReviewDetail, c.whatsappReviewedAt ? `Conferido em ${fmtDateTime(c.whatsappReviewedAt)}` : null].filter(Boolean).join(" · ")
                        : "Abra o WhatsApp, confirme o contato e marque este número como conferido.";
                      return (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            size="sm"
                            variant={c.whatsappReviewed ? "secondary" : "outline"}
                            className={`h-7 gap-1 px-2 text-[11px] ${c.whatsappReviewed ? "text-green-700" : "text-slate-700"}`}
                            disabled={isPending}
                            title={title}
                            aria-label={`${c.whatsappReviewed ? "Conferido" : "Marcar como conferido"}: ${c.empresaNome}`}
                            onClick={() => {
                              const agoraLocal = new Date();
                              markWhatsappReviewed.mutate({
                                supplierKey: c.empresaChave,
                                phone: c.whatsappPhone!,
                                month: agoraLocal.getMonth() + 1,
                                year: agoraLocal.getFullYear(),
                              });
                            }}
                          >
                            {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                            {c.whatsappReviewed ? "Conferido" : "Marcar conferido"}
                          </Button>
                          {c.whatsappReviewedAt && (
                            <span className="text-[10px] text-slate-500">{fmtDateTime(c.whatsappReviewedAt)}</span>
                          )}
                        </div>
                      );
                    })() : <span className="text-slate-400">Indisponível</span>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>

      {/* Relatório mensal para fornecedores — mensagem "esse mês te enviamos X indicações" */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Megaphone className="h-4 w-4 text-blue-700" />
            <h2 className="text-sm font-semibold text-slate-700">Relatório mensal para fornecedores</h2>
          </div>
          <div className="flex items-center gap-1.5">
            <Select value={String(relMes)} onValueChange={v => setRelMes(Number(v))}>
              <SelectTrigger className="h-7 w-[130px] text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>{MESES.map((m, i) => <SelectItem key={m} value={String(i + 1)}>{m}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={String(relAno)} onValueChange={v => setRelAno(Number(v))}>
              <SelectTrigger className="h-7 w-[90px] text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                {[agora.getFullYear(), agora.getFullYear() - 1].map(a => <SelectItem key={a} value={String(a)}>{a}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>
        <p className="mb-2 text-xs text-slate-400">
          Avise cada fornecedor quantas indicações ele recebeu no mês — copie a mensagem individual ou junte todos os
          números abaixo para montar sua lista de transmissão no WhatsApp. Use <code>{"{{quantidade}}"}</code> e{" "}
          <code>{"{{mes}}"}</code> no texto, que a tela substitui sozinha.
        </p>
        <p className="mb-2 text-[11px] leading-4 text-slate-500">
          {statusValidacaoWhatsapp?.configurada
            ? "Consulta direta via ProxyBox, sem enviar mensagens."
            : "Sem chave externa: usamos entregas e leituras anteriores das Campanhas; sem evidencia, o numero fica como Sem historico."}
        </p>
        <Textarea value={mensagemRelatorioAtual} onChange={e => setMensagemRelatorio(e.target.value)} rows={2} className="text-sm" />
        <div className="mt-2 flex justify-end">
          <Button
            size="sm"
            disabled={!mensagemRelatorio || mensagemRelatorio === config?.mensagemRelatorioMensal || salvarConfig.isPending}
            onClick={() => mensagemRelatorio && salvarConfig.mutate({ mensagemRelatorioMensal: mensagemRelatorio })}
          >
            {salvarConfig.isPending ? "Salvando..." : "Salvar mensagem"}
          </Button>
        </div>

        {carregandoRelatorio ? (
          <div className="flex items-center justify-center py-8 text-slate-400"><Loader2 className="h-5 w-5 animate-spin" /></div>
        ) : !relatorio || relatorio.itens.length === 0 ? (
          <Empty><EmptyHeader><EmptyTitle>Nenhuma indicação registrada em {MESES[relMes - 1]}/{relAno}.</EmptyTitle></EmptyHeader></Empty>
        ) : (
          <>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-slate-600">
                {relatorio.itens.length} fornecedores &middot; {relatorio.itens.filter(item => !item.telefone).length} sem telefone &middot; {relatorio.itens.filter(item => item.mensagemEnviada).length} enviadas &middot; {relatorio.itens.filter(item => !item.mensagemEnviada).length} pendentes
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  size="sm" variant="outline" className="h-7 gap-1.5 px-2 text-[11px]"
                  onClick={() => copiarTexto(
                    relatorio.itens.filter(i => i.telefone).map(i => `${numeroComDdi(i.telefone!)} - ${i.empresaNome}`).join("\n"),
                    "Numeros copiados para a lista de transmissao.",
                  )}
                >
                  <Copy className="h-3 w-3" /> Copiar numeros
                </Button>
                <Button
                  size="sm" variant="outline" className="h-7 gap-1.5 px-2 text-[11px]"
                  disabled={atualizandoDadosMubisys || validarWhatsappMutation.isPending}
                  aria-busy={atualizandoDadosMubisys}
                  onClick={atualizarDadosPeloMubiSys}
                  title="Sincroniza telefone, razão social, CNPJ, e-mail e endereço do cadastro do MubiSys."
                >
                  <RefreshCw className={`h-3 w-3 ${atualizandoDadosMubisys ? "animate-spin" : ""}`} />
                  {atualizandoDadosMubisys ? "Sincronizando..." : "Atualizar cadastro MubiSys"}
                </Button>
                <Button
                  size="sm" variant="outline" className="h-7 gap-1.5 px-2 text-[11px]"
                  disabled={atualizandoDadosMubisys || validarWhatsappMutation.isPending || relatorio.itens.every(item => !item.telefone)}
                  onClick={validarTelefonesDoRelatorio}
                  title="Confere o WhatsApp pela API ou pelo historico de Campanhas"
                >
                  {validarWhatsappMutation.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                  {validarWhatsappMutation.isPending ? "Validando" : "Validar WhatsApp"}
                </Button>
              </div>
            </div>
            {atualizandoDadosMubisys && progressoDadosMubisys && (
              <p className="mb-1 text-[11px] text-blue-700" role="status">{progressoDadosMubisys}</p>
            )}
            {relatorio.itens.some(item => item.whatsappTemConta === false) && (
              <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-red-700">
                <XCircle className="h-3.5 w-3.5" />
                {relatorio.itens.filter(item => item.whatsappTemConta === false).length} numero(s) sem WhatsApp confirmado.
              </p>
            )}
            <div className="mt-2 w-full overflow-hidden rounded-md border border-slate-200">
              <Table containerClassName="overflow-x-hidden" className="w-full table-fixed text-[11px]">
                <colgroup>
                  <col className="w-[22%]" /><col className="w-[13%]" /><col className="w-[15%]" />
                  <col className="w-[7%]" /><col className="w-[15%]" /><col className="w-[28%]" />
                </colgroup>
                <TableHeader>
                  <TableRow>
                    <TableHead className="h-8 px-2">Empresa</TableHead>
                    <TableHead className="h-8 px-2">Cidade/UF</TableHead>
                    <TableHead className="h-8 px-2">Ultimo vendedor</TableHead>
                    <TableHead className="h-8 px-1 text-right">Ind.</TableHead>
                    <TableHead className="h-8 px-2">WhatsApp</TableHead>
                    <TableHead className="h-8 px-1 text-right">Mensagem / controle</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {relatorio.itens.map(item => {
                    const texto = montarMensagemRelatorio(mensagemRelatorioAtual, item.quantidade, relMes, relAno);
                    const linkWhatsapp = item.whatsappNumero ? `https://wa.me/${item.whatsappNumero}` : item.whatsappBase;
                    const validacaoAtual = item.telefone && item.whatsappTelefoneValido !== null;
                    const tituloStatus = [item.whatsappDetalhe, item.whatsappVerificadoEm ? fmtDateTime(item.whatsappVerificadoEm) : null].filter(Boolean).join(" | ");
                    return (
                      <TableRow key={item.empresaChave}>
                        <TableCell className="max-w-0 px-2 py-1.5 font-medium" title={item.empresaNome}><span className="block truncate">{item.empresaNome}</span></TableCell>
                        <TableCell className="max-w-0 px-2 py-1.5 text-slate-500" title={[item.cidade, item.estado].filter(Boolean).join("/")}><span className="block truncate">{[item.cidade, item.estado].filter(Boolean).join("/") || "-"}</span></TableCell>
                        <TableCell className="max-w-0 px-2 py-1.5 text-slate-600" title={item.vendedor || "Sem vendedor registrado"}><span className="block truncate">{item.vendedor || "-"}</span></TableCell>
                        <TableCell className="px-1 py-1.5 text-right font-mono">{item.quantidade}</TableCell>
                        <TableCell className="max-w-0 px-2 py-1.5" title={tituloStatus}>
                          {!item.telefone ? <span className="text-slate-400">Sem telefone</span>
                            : !validacaoAtual ? <span className="text-slate-400">Nao verificado</span>
                              : item.whatsappTelefoneValido === false ? <span className="text-amber-700">Telefone invalido</span>
                                : item.whatsappTemConta === false ? <span className="inline-flex items-center gap-1 font-medium text-red-700"><XCircle className="h-3 w-3 shrink-0" />Sem WhatsApp</span>
                                  : item.whatsappTemConta === true ? <span className="inline-flex items-center gap-1 font-medium text-green-700"><CheckCircle2 className="h-3 w-3 shrink-0" />{item.whatsappFonte === "historico_campanhas" ? (item.whatsappDetalhe?.toLowerCase().includes("lida") ? "Lida antes" : "Entregue antes") : "Tem WhatsApp"}</span>
                                    : <span className="text-slate-500">Sem historico</span>}
                        </TableCell>
                        <TableCell className="px-1 py-1 text-right">
                          <div className="flex items-center justify-end gap-0.5">
                            <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0 text-blue-700 hover:bg-blue-50" title="Copiar mensagem" aria-label={`Copiar mensagem para ${item.empresaNome}`} onClick={() => copiarTexto(texto, "Mensagem copiada.")}>
                              <Copy className="h-3.5 w-3.5" />
                            </Button>
                            {linkWhatsapp && item.whatsappTelefoneValido !== false && item.whatsappTemConta !== false && (
                              <a href={`${linkWhatsapp}?text=${encodeURIComponent(texto)}`} target="_blank" rel="noopener noreferrer" title="Abrir conversa no WhatsApp">
                                <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0 text-green-700 hover:bg-green-50" aria-label={`Abrir WhatsApp para ${item.empresaNome}`}>
                                  <MessageCircle className="h-3.5 w-3.5" />
                                </Button>
                              </a>
                            )}
                            <Button
                              size="sm" variant={item.mensagemEnviada ? "secondary" : "outline"}
                              className={`h-7 shrink-0 gap-1 px-1.5 text-[10px] ${item.mensagemEnviada ? "text-green-700" : "text-slate-600"}`}
                              disabled={atualizarStatusMensagemMutation.isPending}
                              title={item.mensagemEnviada ? `Enviada${item.mensagemEnviadaPor ? ` por ${item.mensagemEnviadaPor}` : ""}${item.mensagemEnviadaEm ? ` em ${fmtDateTime(item.mensagemEnviadaEm)}` : ""} - clique para reabrir como pendente` : "Marcar como enviada"}
                              onClick={() => atualizarStatusMensagemMutation.mutate({ mes: relMes, ano: relAno, empresaChave: item.empresaChave, mensagemEnviada: !item.mensagemEnviada })}
                            >
                              {item.mensagemEnviada ? <Check className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                              {item.mensagemEnviada ? "Enviada" : "Pendente"}
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </div>

      {/* Simulador de busca por proximidade / CEP (raio 300 km) */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-2 flex items-center gap-2">
          <MapPin className="h-4 w-4 text-blue-700" />
          <h2 className="text-sm font-semibold text-slate-700">Simulador de busca por CEP (Raio de 300 km)</h2>
        </div>
        <p className="mb-3 text-xs text-slate-500">
          Simule a experiência do cliente final: busca por proximidade em 300 km, ou os 2 mais próximos caso não haja ninguém no raio.
        </p>

        <form
          className="mb-3 flex max-w-md gap-2"
          onSubmit={e => {
            e.preventDefault();
            void executarSimulacaoCep();
          }}
        >
          <Input
            placeholder="Digite o CEP (ex: 13480-000)"
            value={cepSimulacao}
            onChange={e => setCepSimulacao(e.target.value)}
            className="text-xs"
          />
          <Button type="submit" size="sm" disabled={carregandoCep} className="gap-1.5 shrink-0 bg-blue-700 hover:bg-blue-800">
            {carregandoCep ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
            Buscar
          </Button>
          {resultadoCep && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setResultadoCep(null);
                setCepSimulacao("");
              }}
            >
              Limpar
            </Button>
          )}
        </form>

        {resultadoCep && (
          <div className="space-y-3">
            <div className={`p-3 rounded-lg border text-xs ${resultadoCep.houveCorrespondencia ? "bg-blue-50 border-blue-200 text-blue-900" : "bg-amber-50 border-amber-200 text-amber-900"}`}>
              {resultadoCep.houveNoRaio ? (
                <div>
                  Localização: <strong>{resultadoCep.cliente.cidade} - {resultadoCep.cliente.uf}</strong> (CEP {resultadoCep.cliente.cep}) — <strong>{resultadoCep.totalNoRaio} parceiro(s)</strong> dentro de 300 km.
                  {resultadoCep.totalCorrespondencias > resultadoCep.totalNoRaio && (
                    <span> Também há {resultadoCep.totalCorrespondencias - resultadoCep.totalNoRaio} parceiro(s) com cobertura estadual ou nacional.</span>
                  )}
                </div>
              ) : resultadoCep.houveCorrespondencia ? (
                <div>
                  Nenhum parceiro com cobertura local em até 300 km de <strong>{resultadoCep.cliente.cidade} - {resultadoCep.cliente.uf}</strong>. A busca encontrou <strong>{resultadoCep.totalCorrespondencias} parceiro(s)</strong> com cobertura para essa região.
                </div>
              ) : (
                <div>
                  Nenhuma cobertura declarada foi encontrada para <strong>{resultadoCep.cliente.cidade} - {resultadoCep.cliente.uf}</strong>. Indicando os <strong>2 parceiros mais próximos</strong> como alternativa:
                </div>
              )}
            </div>

            <Table className="text-xs">
              <TableHeader>
                <TableRow>
                  <TableHead>Distância</TableHead>
                  <TableHead>Empresa</TableHead>
                  <TableHead>Cidade/UF</TableHead>
                  <TableHead>Abrangência / instalação</TableHead>
                  <TableHead>WhatsApp com Cidade</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {resultadoCep.fornecedores.map((f: any, i: number) => (
                  <TableRow key={i}>
                    <TableCell className="font-mono font-semibold">
                      {f.mesmaCidade ? (
                        <Badge variant="outline" className="border-green-300 text-green-700">Na mesma cidade</Badge>
                      ) : (
                        <Badge variant="outline" className="border-blue-300 text-blue-700">{f.distanciaKm} km</Badge>
                      )}
                    </TableCell>
                    <TableCell className="font-medium">
                      {f.destaque ? "🏆 " : ""}{f.nome}
                    </TableCell>
                    <TableCell className="text-slate-500">{f.cidade} - {f.estado}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{rotuloAbrangenciaAtendimento(f.abrangenciaAtendimento, f.estado)}</Badge>
                      {rotuloModalidadeAtendimento(f.modalidadeAtendimento) && (
                        <div className="mt-1 text-[10px] text-slate-500">{rotuloModalidadeAtendimento(f.modalidadeAtendimento)}</div>
                      )}
                    </TableCell>
                    <TableCell>
                      {f.whatsapp ? (
                        <a href={f.whatsapp} target="_blank" rel="noopener noreferrer" className="text-green-700 hover:underline flex items-center gap-1">
                          <MessageCircle className="h-3.5 w-3.5" /> Testar link
                        </a>
                      ) : (
                        <span className="text-slate-400 italic">Sem WhatsApp</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      {/* Prévia do guia (o que o site público mostra) */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-sm font-semibold text-slate-700">Prévia — o que o site público mostra agora</h2>
        {carregandoGuia ? (
          <div className="flex items-center justify-center py-8 text-slate-400"><Loader2 className="h-5 w-5 animate-spin" /></div>
        ) : !guia || guia.estados.length === 0 ? (
          <Empty><EmptyHeader><EmptyTitle>Nenhum fornecedor qualifica no momento.</EmptyTitle></EmptyHeader></Empty>
        ) : (
          <div className="max-h-[26rem] space-y-4 overflow-y-auto pr-1">
            {guia.estados.map(e => (
              <div key={e.uf}>
                <div className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-600">
                  <span>{e.uf} — {e.nome}</span>
                  <span className="text-slate-400">{e.total}</span>
                </div>
                {e.cidades.map(c => (
                  <div key={c.cidade} className="mb-1 flex flex-wrap gap-1 pl-2">
                    <span className="text-[11px] font-medium text-slate-400">{c.cidade}:</span>
                    {c.fornecedores.map(f => (
                      <span key={f.nome} className="text-[11px] text-slate-600">
                      {f.destaque ? "🏆 " : ""}{f.nome}{f.abrangenciaAtendimento === "estado" ? ` (atende todo o ${e.uf})` : ""}{f.abrangenciaAtendimento === "brasil" ? " (atende todo o Brasil)" : ""}{f.cidadeBase && f.estadoBase ? ` (base em ${f.cidadeBase}/${f.estadoBase})` : ""}{f.telefone ? "" : " (sem telefone)"};
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </TabsContent>
  </Tabs>

  {/* Diálogo: visualizar e editar o perfil do parceiro */}
  <Dialog open={!!editandoQ} onOpenChange={aberto => { if (!aberto) { setEditandoQ(null); setNovoOutroItemModal(""); setMenuProdutosModalExpandido(false); setCampoOutroProdutoModalAberto(false); } }}>
    <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Perfil do parceiro</DialogTitle>
      </DialogHeader>
      {editandoQ && (
        <div className="space-y-5">
          <div className="rounded-lg bg-slate-50 p-3">
            <div className="text-sm font-semibold text-slate-800">{editandoQ.empresaNome}</div>
            <div className="text-xs text-slate-500">
              {editandoQ.cidade ? `${editandoQ.cidade} / ${editandoQ.estado}` : "Localização não informada"}
              {" · "}{editandoQ.status === "preenchido" ? "Perfil preenchido" : "Perfil ainda não preenchido"}
            </div>
          </div>

          <div className="space-y-2 rounded-lg border border-slate-200 p-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-800">Dados cadastrais do MubiSys</h3>
              <p className="text-xs text-slate-500">Consulta somente leitura. Atualize esses dados no MubiSys e use “Atualizar cadastro MubiSys” para sincronizar.</p>
            </div>
            {editandoQ.cadastroMubisys ? (
              <dl className="grid gap-2 text-xs sm:grid-cols-2">
                {[
                  { label: "Nome fantasia", value: editandoQ.cadastroMubisys.nomeFantasia },
                  { label: "Razão social", value: editandoQ.cadastroMubisys.razaoSocial },
                  { label: "CNPJ / CPF", value: editandoQ.cadastroMubisys.cnpjCpf },
                  { label: "E-mail", value: editandoQ.cadastroMubisys.email },
                  { label: "Endereço", value: editandoQ.cadastroMubisys.endereco, wide: true },
                ].map(campo => (
                  <div key={campo.label} className={campo.wide ? "sm:col-span-2" : "min-w-0"}>
                    <dt className="font-medium text-slate-500">{campo.label}</dt>
                    <dd className="break-words text-slate-800">{campo.value || "Não informado no MubiSys"}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-xs text-slate-500">Nenhum cadastro foi associado pelo nome da empresa. Sincronize o MubiSys para conferir.</p>
            )}
          </div>

          <div className="space-y-2">
            <label className="text-xs font-medium text-slate-700">Logo da empresa</label>
            <div className="flex items-center gap-3">
              {editandoQ.logoUrl && (
                <img src={editandoQ.logoUrl} alt={`Logo de ${editandoQ.empresaNome}`} className="h-12 w-12 rounded border object-contain p-1" />
              )}
              <Input
                type="url"
                placeholder="https://..."
                value={editandoQ.logoUrl ?? ""}
                onChange={e => setEditandoQ({ ...editandoQ, logoUrl: e.target.value })}
              />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className={`inline-flex cursor-pointer items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 ${uploadLogoAdminMutation.isPending ? "pointer-events-none opacity-60" : ""}`}>
                {uploadLogoAdminMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4 text-blue-600" />}
                {uploadLogoAdminMutation.isPending ? "Enviando logo..." : "Enviar arquivo de logo"}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  className="hidden"
                  disabled={uploadLogoAdminMutation.isPending}
                  onChange={enviarLogoDoPerfil}
                />
              </label>
              <p className="text-[11px] text-slate-400">Cole uma URL ou envie PNG, JPG, WEBP ou SVG (até 5 MB).</p>
            </div>
          </div>

          <div className="space-y-3 rounded-lg border p-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-800">Abrangência do atendimento</h3>
              <p className="text-xs text-slate-500">As opções usam a cidade e o estado-base informados no cadastro do parceiro.</p>
            </div>
            <div className="space-y-2" role="radiogroup" aria-label="Abrangência de atendimento">
              {[
                { value: "cidade", label: `Somente ${editandoQ.cidade || "a própria cidade"}` },
                { value: "raio", label: "Cidade e cidades próximas em até 300 km" },
                { value: "estado", label: `Todo o estado${editandoQ.estado ? ` (${editandoQ.estado})` : ""}` },
                { value: "brasil", label: "Todo o Brasil" },
              ].map(opcao => (
                <label key={opcao.value} className={`flex cursor-pointer items-center gap-2 rounded-lg border p-2 text-sm ${editandoQ.abrangenciaAtendimento === opcao.value ? "border-blue-400 bg-blue-50" : "border-slate-200"}`}>
                  <input
                    type="radio"
                    name="adminAbrangenciaAtendimento"
                    value={opcao.value}
                    checked={editandoQ.abrangenciaAtendimento === opcao.value}
                    onChange={() => setEditandoQ({ ...editandoQ, abrangenciaAtendimento: opcao.value })}
                    className="accent-blue-700"
                  />
                  {opcao.label}
                </label>
              ))}
            </div>
            {(editandoQ.abrangenciaAtendimento === "estado" || editandoQ.abrangenciaAtendimento === "brasil") && (
              <fieldset className="rounded-lg border border-blue-200 bg-blue-50/50 p-3">
                <legend className="px-1 text-xs font-semibold text-slate-700">Instalação fora da cidade-base</legend>
                {!editandoQ.modalidadeAtendimento && (
                  <p className="mb-2 text-xs text-amber-700">Selecione uma modalidade para continuar.</p>
                )}
                <div className="grid gap-2 sm:grid-cols-3">
                  {[
                    { value: "com_instalacao", label: "Com instalação" },
                    { value: "sem_instalacao", label: "Sem instalação (envio)" },
                    { value: "ambos", label: "Com ou sem instalação" },
                  ].map(opcao => (
                    <label key={opcao.value} className="flex cursor-pointer items-center gap-2 rounded-md border bg-white p-2 text-xs">
                      <input
                        type="radio"
                        name="adminModalidadeAtendimento"
                        value={opcao.value}
                        checked={editandoQ.modalidadeAtendimento === opcao.value}
                        onChange={() => setEditandoQ({ ...editandoQ, modalidadeAtendimento: opcao.value })}
                        className="accent-blue-700"
                      />
                      {opcao.label}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
          </div>
          <div className="space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-800">Produtos e serviços</h3>
              <p className="text-xs text-slate-500">Marque o que este parceiro fabrica ou instala.</p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {(menuProdutosModalExpandido
                ? PRODUTOS_FORNECEDOR_PADRAO
                : PRODUTOS_FORNECEDOR_PADRAO.slice(0, PRODUTOS_FORNECEDOR_MENU_INICIAL)
              ).map(prod => {
                const ativo = editandoQ.produtos.includes(prod.label);
                return (
                  <label key={prod.id} className="flex cursor-pointer items-center gap-2 rounded-md border p-2 text-xs">
                    <Checkbox
                      checked={ativo}
                      onCheckedChange={v => setEditandoQ({
                        ...editandoQ,
                        produtos: v
                          ? [...editandoQ.produtos, prod.label]
                          : editandoQ.produtos.filter((item: string) => item !== prod.label),
                      })}
                    />
                    <span>{prod.label}</span>
                  </label>
                );
              })}
              <Button
                type="button"
                variant="ghost"
                aria-expanded={menuProdutosModalExpandido}
                onClick={() => setMenuProdutosModalExpandido(aberto => !aberto)}
                className="sm:col-span-2 justify-start gap-2 border border-dashed border-blue-200 text-blue-700 hover:bg-blue-50"
              >
                <Plus className="h-4 w-4" />
                {menuProdutosModalExpandido ? "Recolher Menu" : "Expandir Menu"}
                {!menuProdutosModalExpandido && (
                  <span className="font-normal text-slate-500">— mais produtos e serviços</span>
                )}
              </Button>
            </div>
            <Button
              type="button"
              variant="outline"
              aria-expanded={campoOutroProdutoModalAberto}
              onClick={() => setCampoOutroProdutoModalAberto(aberto => !aberto)}
              className="w-full justify-start gap-2 border-dashed"
            >
              <Plus className="h-4 w-4" /> {"Outros produtos/serv\u00e7os"}
              {editandoQ.outrosProdutos.length > 0 && (
                <span className="font-normal text-slate-500">({editandoQ.outrosProdutos.length} cadastrado(s))</span>
              )}
            </Button>
            {campoOutroProdutoModalAberto && (
            <div className="flex gap-2">
              <Input
                value={novoOutroItemModal}
                onChange={e => setNovoOutroItemModal(e.target.value)}
                onKeyDown={e => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    const produto = novoOutroItemModal.trim();
                    if (produto && !editandoQ.outrosProdutos.includes(produto)) {
                      setEditandoQ({ ...editandoQ, outrosProdutos: [...editandoQ.outrosProdutos, produto] });
                    }
                    setNovoOutroItemModal("");
                  }
                }}
                placeholder="Outro produto ou serviço"
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  const produto = novoOutroItemModal.trim();
                  if (produto && !editandoQ.outrosProdutos.includes(produto)) {
                    setEditandoQ({ ...editandoQ, outrosProdutos: [...editandoQ.outrosProdutos, produto] });
                  }
                  setNovoOutroItemModal("");
                }}
              >Adicionar</Button>
            </div>
            )}
            {editandoQ.outrosProdutos.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {editandoQ.outrosProdutos.map((produto: string) => (
                  <Badge key={produto} variant="secondary" className="gap-1">
                    {produto}
                    <button
                      type="button"
                      aria-label={`Remover ${produto}`}
                      onClick={() => setEditandoQ({
                        ...editandoQ,
                        outrosProdutos: editandoQ.outrosProdutos.filter((item: string) => item !== produto),
                      })}
                      className="ml-1 text-slate-500 hover:text-red-600"
                    >×</button>
                  </Badge>
                ))}
              </div>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-medium text-slate-600">WhatsApp para orçamentos</label>
              <Input value={editandoQ.whatsapp ?? ""} onChange={e => setEditandoQ({ ...editandoQ, whatsapp: e.target.value })} />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600">Telefone alternativo</label>
              <Input value={editandoQ.telefoneContato ?? ""} onChange={e => setEditandoQ({ ...editandoQ, telefoneContato: e.target.value })} />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600">Instagram</label>
              <Input value={editandoQ.instagram ?? ""} onChange={e => setEditandoQ({ ...editandoQ, instagram: e.target.value })} placeholder="@empresa" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600">Site ou portfólio</label>
              <Input value={editandoQ.site ?? ""} onChange={e => setEditandoQ({ ...editandoQ, site: e.target.value })} placeholder="www.empresa.com.br" />
            </div>
            <div className="sm:col-span-2">
              <label className="text-xs font-medium text-slate-600">Apresentação da empresa</label>
              <Textarea rows={3} value={editandoQ.descricao ?? ""} onChange={e => setEditandoQ({ ...editandoQ, descricao: e.target.value })} />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => { setEditandoQ(null); setNovoOutroItemModal(""); }}>Cancelar</Button>
            <Button
              disabled={salvarAdminQMutation.isPending || uploadLogoAdminMutation.isPending || ((editandoQ.abrangenciaAtendimento === "estado" || editandoQ.abrangenciaAtendimento === "brasil") && !editandoQ.modalidadeAtendimento)}
              onClick={() => salvarAdminQMutation.mutate({
                empresaChave: editandoQ.empresaChave,
                logoUrl: editandoQ.logoUrl || null,
                abrangenciaAtendimento: editandoQ.abrangenciaAtendimento,
                modalidadeAtendimento: editandoQ.modalidadeAtendimento ?? null,
                atendeCidadesVizinhas: editandoQ.atendeCidadesVizinhas,
                raioAtendimentoKm: editandoQ.raioAtendimentoKm === "" ? null : Number(editandoQ.raioAtendimentoKm),
                cidadesAtendidas: editandoQ.cidadesAtendidas || null,
                produtos: editandoQ.produtos,
                outrosProdutos: editandoQ.outrosProdutos,
                telefoneContato: editandoQ.telefoneContato || null,
                whatsapp: editandoQ.whatsapp || null,
                instagram: editandoQ.instagram || null,
                site: editandoQ.site || null,
                descricao: editandoQ.descricao || null,
                marcarComoPreenchido: true,
              })}
            >
              {salvarAdminQMutation.isPending ? "Salvando..." : "Salvar perfil"}
            </Button>
          </DialogFooter>
        </div>
      )}
    </DialogContent>
  </Dialog>

  {/* Diálogo: novo ajuste manual */}
      <Dialog open={!!novoOverride} onOpenChange={aberto => { if (!aberto) setNovoOverride(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Novo ajuste manual</DialogTitle></DialogHeader>
          {novoOverride && (
            <div className="space-y-3">
              <div>
                <label className="text-xs font-medium text-slate-600">Nome da empresa (como aparece no MubiSys)</label>
                <Input value={novoOverride.empresa} onChange={e => setNovoOverride({ ...novoOverride, empresa: e.target.value })} autoFocus />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600">Ação</label>
                <Select value={novoOverride.acao} onValueChange={(v: "incluir" | "excluir") => setNovoOverride({ ...novoOverride, acao: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="excluir">Excluir da lista (mesmo que qualifique)</SelectItem>
                    <SelectItem value="incluir">Forçar inclusão (mesmo sem qualificar)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {novoOverride.acao === "incluir" && (
                <>
                  <p className="text-xs text-slate-400">
                    Preencha se a empresa não tiver O.S. recente o bastante para puxar isso sozinha.
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <Input placeholder="Telefone (67999998888)" value={novoOverride.telefone} onChange={e => setNovoOverride({ ...novoOverride, telefone: e.target.value })} />
                    <Input placeholder="UF" maxLength={2} value={novoOverride.estado} onChange={e => setNovoOverride({ ...novoOverride, estado: e.target.value.toUpperCase() })} />
                  </div>
                  <Input placeholder="Cidade" value={novoOverride.cidade} onChange={e => setNovoOverride({ ...novoOverride, cidade: e.target.value })} />
                </>
              )}
              <label className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5">
                <Checkbox
                  checked={novoOverride.destaqueForcado}
                  onCheckedChange={v => setNovoOverride({ ...novoOverride, destaqueForcado: v === true })}
                  className="mt-0.5"
                />
                <span className="text-xs text-amber-900">
                  🏆 Forçar troféu de "mais procurada" desta empresa na cidade dela, ignorando a
                  contagem automática de pedidos. Só tem efeito se houver 2+ fornecedores na
                  mesma cidade e se esta empresa aparecer no guia (qualificada automaticamente ou
                  com "Forçar inclusão" marcado acima).
                </span>
              </label>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setNovoOverride(null)}>Cancelar</Button>
            <Button
              disabled={!novoOverride?.empresa.trim() || salvarOverride.isPending}
              onClick={() => novoOverride && salvarOverride.mutate({
                empresa: novoOverride.empresa, acao: novoOverride.acao,
                telefone: novoOverride.telefone || undefined, cidade: novoOverride.cidade || undefined, estado: novoOverride.estado || undefined,
                destaqueForcado: novoOverride.destaqueForcado,
              })}
            >
              {salvarOverride.isPending ? "Salvando..." : "Salvar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirmar remoção de ajuste */}
      <AlertDialog open={removendoId !== null} onOpenChange={aberto => { if (!aberto) setRemovendoId(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover este ajuste?</AlertDialogTitle>
            <AlertDialogDescription>A empresa volta a seguir só a regra automática (2+ compras em 12 meses, ativa há até 4 meses).</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction className="bg-red-600 hover:bg-red-700" onClick={() => removendoId != null && removerOverride.mutate({ id: removendoId })}>
              Remover
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
