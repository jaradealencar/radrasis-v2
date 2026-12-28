import { useEffect, useMemo, useState } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { trpc, type RouterOutputs } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { urlOrdemServicoMubiSys } from "@/lib/mubisys";

type Ordem = RouterOutputs["pcp"]["listar"][number];
type StatusSetor = "nao_iniciado" | "em_andamento" | "concluido" | "atrasado" | "bloqueado";
type ConfiguracaoSetor = { setorNome: string; ativo: boolean; status: StatusSetor };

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

function configurarSetores(ordem: Ordem): ConfiguracaoSetor[] {
  return SETORES.map(([setorNome]) => {
    const existente = ordem.setores.find((setor) => setor.setorNome === setorNome);
    return {
      setorNome,
      ativo: existente?.ativo ?? ["projeto", "expedicao"].includes(setorNome),
      status: (existente?.status ?? "nao_iniciado") as StatusSetor,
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
  const ordemTemClassificacaoMinima = useMemo(() => setores.filter((setor) => setor.ativo && !["projeto", "expedicao"].includes(setor.setorNome)).length === 0, [setores]);

  useEffect(() => {
    if (!open || !ordem) return;
    setPrazo(dataISO(ordem.dataPrazo));
    setSetores(configurarSetores(ordem));
  }, [open, ordem]);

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

  const enviar = () => {
    if (!ordem || !prazo) {
      toast.error("Informe o prazo de entrega.");
      return;
    }
    salvar.mutate({ ordemId: ordem.id, dataPrazo: prazo, setores });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Editar O.S. {ordem?.osNumero} no PCP</DialogTitle>
          <DialogDescription>Revise as etapas identificadas, ajuste o andamento e defina o prazo de entrega.</DialogDescription>
          {ordem?.mubisysOsId && (
            <a
              href={urlOrdemServicoMubiSys(ordem.mubisysOsId)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-blue-700 hover:text-blue-900 hover:underline"
            >
              <ExternalLink size={14} />Abrir O.S. no MubiSys
            </a>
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
              <p className="text-xs text-muted-foreground">Projeto e despacho permanecem como etapas obrigatórias. As demais podem ser incluídas ou retiradas.</p>
            </div>
            <div className="grid gap-2 md:grid-cols-2">
              {setores.map((setor) => {
                const [_, rotulo] = SETORES.find(([nome]) => nome === setor.setorNome)!;
                const obrigatorio = ["projeto", "expedicao"].includes(setor.setorNome);
                return (
                  <div key={setor.setorNome} className="flex items-center gap-3 rounded-lg border p-3">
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
