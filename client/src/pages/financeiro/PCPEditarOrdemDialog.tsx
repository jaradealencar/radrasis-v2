import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { trpc, type RouterOutputs } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import PCPLinkMubiSys from "@/components/PCPLinkMubiSys";

type Ordem = RouterOutputs["pcp"]["listar"][number];
type StatusSetor = "nao_iniciado" | "em_andamento" | "concluido" | "atrasado" | "bloqueado";
type ConfiguracaoSetor = {
  setorNome: string;
  ativo: boolean;
  status: StatusSetor;
  colaboradorId: string | null;
  colaboradorNome: string | null;
};

const SETORES = [
  ["projeto", "Projeto"],
  ["corte_router", "Corte Router"],
  ["corte_laser_co2", "Corte laser CO₂"],
  ["corte_laser", "Laser Fibra"],
  ["dobra_perfil", "Dobra de perfil"],
  ["solda", "Solda"],
  ["pintura", "Pintura"],
  ["impressao_gabarito", "Impressão de gabarito"],
  ["impressao_3d", "Impressão 3D"],
  ["impressao_adesivo", "Impressão de adesivo"],
  ["montagem", "Montagem"],
  ["expedicao", "Despacho / expedição"],
] as const;

const STATUS = [
  ["nao_iniciado", "Não iniciado"],
  ["em_andamento", "Em andamento"],
  ["concluido", "Concluído"],
  ["atrasado", "Atrasado"],
  ["bloqueado", "Bloqueado"],
] as const;

function dataISO(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : "";
}

function configurarSetores(
  ordem: Ordem,
  padroes: RouterOutputs["pcp"]["listarCapacidades"],
  colaboradores: RouterOutputs["precificacao"]["listarColaboradores"],
): ConfiguracaoSetor[] {
  const padraoPorSetor = new Map(padroes.map(padrao => [padrao.setorNome, padrao]));
  const nomePorId = new Map(colaboradores.map(colaborador => [colaborador.id, colaborador.nome]));
  return SETORES.map(([setorNome]) => {
    const existente = ordem.setores.find((setor) => setor.setorNome === setorNome);
    const padrao = padraoPorSetor.get(setorNome);
    const colaboradorId = existente
      ? existente.colaboradorId
      : padrao?.colaboradorPadraoId && nomePorId.has(padrao.colaboradorPadraoId)
        ? padrao.colaboradorPadraoId
        : null;
    return {
      setorNome,
      ativo: existente?.ativo ?? ["projeto", "expedicao"].includes(setorNome),
      status: (existente?.status ?? "nao_iniciado") as StatusSetor,
      colaboradorId,
      colaboradorNome: existente?.colaboradorNome ?? (colaboradorId ? nomePorId.get(colaboradorId) ?? null : null),
    };
  });
}

export default function PCPEditarOrdemDialog({
  ordem,
  open,
  onOpenChange,
}: {
  ordem: Ordem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const utils = trpc.useUtils();
  const [prazo, setPrazo] = useState("");
  const [setores, setSetores] = useState<ConfiguracaoSetor[]>([]);
  const capacidadesQuery = trpc.pcp.listarCapacidades.useQuery(undefined, { enabled: open });
  const colaboradoresQuery = trpc.precificacao.listarColaboradores.useQuery(undefined, { enabled: open });
  const ordemTemClassificacaoMinima = useMemo(() => setores.filter((setor) => setor.ativo && !["projeto", "expedicao"].includes(setor.setorNome)).length === 0, [setores]);

  useEffect(() => {
    if (!open || !ordem) return;
    setPrazo(dataISO(ordem.dataPrazo));
    setSetores(configurarSetores(ordem, capacidadesQuery.data ?? [], colaboradoresQuery.data ?? []));
  }, [open, ordem, capacidadesQuery.data, colaboradoresQuery.data]);

  const salvar = trpc.pcp.editarOrdem.useMutation({
    onSuccess: async () => {
      toast.success(`O.S. ${ordem?.osNumero} atualizada no PCP.`);
      onOpenChange(false);
      await utils.pcp.listar.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const alterarAtivo = (setorNome: string, ativo: boolean) => {
    setSetores((atuais) => atuais.map((setor) => setor.setorNome === setorNome ? { ...setor, ativo } : setor));
  };

  const alterarStatus = (setorNome: string, status: StatusSetor) => {
    setSetores((atuais) => atuais.map((setor) => setor.setorNome === setorNome ? { ...setor, status } : setor));
  };

  const alterarColaborador = (setorNome: string, colaboradorId: string | null) => {
    const nome = colaboradorId
      ? colaboradoresQuery.data?.find(colaborador => colaborador.id === colaboradorId)?.nome ?? null
      : null;
    setSetores((atuais) => atuais.map((setor) => setor.setorNome === setorNome
      ? { ...setor, colaboradorId, colaboradorNome: nome }
      : setor));
  };

  const enviar = () => {
    if (!ordem || !prazo) {
      toast.error("Informe o prazo de entrega.");
      return;
    }
    salvar.mutate({
      ordemId: ordem.id,
      dataPrazo: prazo,
      setores: setores.map(({ setorNome, ativo, status, colaboradorId }) => {
        const colaboradorInativo = Boolean(
          colaboradorId && !colaboradoresQuery.data?.some(colaborador => colaborador.id === colaboradorId)
        );
        return {
          setorNome,
          ativo,
          status,
          ...(colaboradorInativo ? {} : { colaboradorId }),
        };
      }),
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Editar O.S. {ordem?.osNumero} no PCP</DialogTitle>
          <DialogDescription>Revise as etapas identificadas, ajuste o andamento e defina o prazo de entrega.</DialogDescription>
          {ordem && (
            <PCPLinkMubiSys
              ordemId={ordem.id}
              osNumero={ordem.osNumero}
              mubisysOsId={ordem.mubisysOsId}
            />
          )}
        </DialogHeader>

        <div className="space-y-5">
          <div className="max-w-xs space-y-2">
            <Label htmlFor="pcp-prazo-entrega">Prazo de entrega</Label>
            <Input id="pcp-prazo-entrega" type="date" value={prazo} onChange={(event) => setPrazo(event.target.value)} />
          </div>

          {ordemTemClassificacaoMinima && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
              <div className="flex items-center gap-2 font-medium"><Badge variant="outline" className="border-amber-400 text-amber-900">Revisar</Badge>O catálogo não identificou etapas produtivas nesta O.S.</div>
              <p className="mt-1">Marque os setores que aparecem na composição ou na descrição do pedido. A classificação e suas alterações ficam guardadas no PCP.</p>
            </div>
          )}

          <div className="space-y-2">
            <div>
              <h3 className="text-sm font-semibold">Setores e andamento</h3>
              <p className="text-xs text-muted-foreground">Projeto e despacho permanecem como etapas obrigatórias. As demais podem ser incluídas ou retiradas. As mudanças de responsável ficam no histórico do processo.</p>
            </div>
            <div className="grid gap-2 md:grid-cols-2">
              {setores.map((setor) => {
                const [_, rotulo] = SETORES.find(([nome]) => nome === setor.setorNome)!;
                const obrigatorio = ["projeto", "expedicao"].includes(setor.setorNome);
                const colaboradorAtualEstaInativo = Boolean(
                  setor.colaboradorId && !colaboradoresQuery.data?.some(colaborador => colaborador.id === setor.colaboradorId)
                );
                const colaboradorPadrao = capacidadesQuery.data?.find(item => item.setorNome === setor.setorNome);
                return (
                  <div key={setor.setorNome} className="space-y-3 rounded-lg border p-3">
                    <div className="flex items-center gap-3">
                      <Checkbox
                        id={`pcp-setor-${setor.setorNome}`}
                        checked={setor.ativo}
                        disabled={obrigatorio}
                        onCheckedChange={(checked) => alterarAtivo(setor.setorNome, checked === true)}
                      />
                      <Label htmlFor={`pcp-setor-${setor.setorNome}`} className="min-w-0 flex-1 cursor-pointer text-sm">{rotulo}</Label>
                      <Select value={setor.status} onValueChange={(value) => alterarStatus(setor.setorNome, value as StatusSetor)} disabled={!setor.ativo}>
                        <SelectTrigger className="h-8 w-36 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>{STATUS.map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                    <div className="grid gap-1.5 pl-7">
                      <Label htmlFor={`pcp-colaborador-${setor.setorNome}`} className="text-xs text-muted-foreground">Colaborador responsável</Label>
                      <Select
                        value={setor.colaboradorId ?? "nenhum"}
                        onValueChange={value => alterarColaborador(setor.setorNome, value === "nenhum" ? null : value)}
                        disabled={!setor.ativo || colaboradoresQuery.isLoading}
                      >
                        <SelectTrigger id={`pcp-colaborador-${setor.setorNome}`} className="h-9 text-sm">
                          <SelectValue placeholder="Selecionar colaborador" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="nenhum">Sem atribuição</SelectItem>
                          {colaboradorAtualEstaInativo && setor.colaboradorId && (
                            <SelectItem value={setor.colaboradorId}>{setor.colaboradorNome ?? "Colaborador inativo"} · inativo</SelectItem>
                          )}
                          {colaboradoresQuery.data?.map(colaborador => (
                            <SelectItem key={colaborador.id} value={colaborador.id}>
                              {colaborador.nome}{colaboradorPadrao?.colaboradorPadraoId === colaborador.id ? " · padrão" : ""}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {colaboradorPadrao?.colaboradorPadraoNome && !setor.colaboradorId && (
                        <p className="text-xs text-muted-foreground">Padrão do processo: {colaboradorPadrao.colaboradorPadraoNome}</p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={enviar} disabled={salvar.isPending || !ordem || !prazo}>
            {salvar.isPending && <Loader2 className="mr-2 animate-spin" size={16} />}
            Salvar O.S.
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
