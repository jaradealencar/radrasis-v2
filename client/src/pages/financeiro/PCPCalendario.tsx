import { useState } from "react";
import { CalendarRange, ChartNoAxesGantt } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { RouterOutputs } from "@/lib/trpc";
import PCPCalendarioMapa from "./PCPCalendarioMapa";
import PCPCalendarioSemanal from "./PCPCalendarioSemanal";

type Ordem = RouterOutputs["pcp"]["listar"][number];

export default function PCPCalendario({
  ordens,
  onEditarOrdem,
}: {
  ordens: Ordem[];
  onEditarOrdem: (ordem: Ordem) => void;
}) {
  const [visao, setVisao] = useState("progresso");

  return (
    <div className="space-y-3">
      <Tabs value={visao} onValueChange={setVisao}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <TabsList
            aria-label="Visão do calendário PCP"
            className="h-9 bg-slate-100 p-1"
          >
            <TabsTrigger value="progresso" className="gap-1.5 px-3 text-xs">
              <ChartNoAxesGantt size={15} />
              Mapa de progresso
            </TabsTrigger>
            <TabsTrigger value="semanal" className="gap-1.5 px-3 text-xs">
              <CalendarRange size={15} />
              Carga semanal
            </TabsTrigger>
          </TabsList>
          <p className="text-xs text-muted-foreground">
            Acompanhe o cronograma por O.S. ou a ocupação diária de cada
            processo.
          </p>
        </div>
        <TabsContent value="progresso" className="mt-3">
          <PCPCalendarioMapa ordens={ordens} onEditarOrdem={onEditarOrdem} />
        </TabsContent>
        <TabsContent value="semanal" className="mt-3">
          <PCPCalendarioSemanal ordens={ordens} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
