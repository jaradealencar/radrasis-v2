import { ExternalLink } from "lucide-react";
import type { MouseEvent } from "react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { urlOrdemServicoMubiSys } from "@/lib/mubisys";

export default function PCPLinkMubiSys({
  ordemId,
  osNumero,
  mubisysOsId,
  compacto = false,
}: {
  ordemId: number;
  osNumero: string;
  mubisysOsId: number | null;
  compacto?: boolean;
}) {
  const resolver = trpc.pcp.resolverLinkMubiSys.useMutation();

  const abrir = async (event: MouseEvent<HTMLAnchorElement>) => {
    event.stopPropagation();
    if (mubisysOsId) return;
    event.preventDefault();

    const novaAba = window.open("about:blank", "_blank");
    if (novaAba) novaAba.opener = null;
    try {
      const { url } = await resolver.mutateAsync({ ordemId });
      if (novaAba) novaAba.location.replace(url);
      else window.location.assign(url);
    } catch (error) {
      novaAba?.close();
      toast.error(error instanceof Error ? error.message : `Não foi possível abrir a O.S. ${osNumero} no MubiSys.`);
    }
  };

  return (
    <a
      href={mubisysOsId ? urlOrdemServicoMubiSys(mubisysOsId) : "#mubisys-os"}
      target="_blank"
      rel="noopener noreferrer"
      onClick={abrir}
      aria-label={`Abrir O.S. ${osNumero} no MubiSys`}
      className={compacto
        ? "inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900 hover:underline"
        : "inline-flex w-fit items-center gap-1.5 text-sm font-medium text-blue-700 hover:text-blue-900 hover:underline"}
    >
      <ExternalLink size={compacto ? 13 : 14} />{compacto ? "Abrir no MubiSys" : "Abrir O.S. no MubiSys"}
    </a>
  );
}
