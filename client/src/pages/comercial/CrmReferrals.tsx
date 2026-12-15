import {
  useDeferredValue,
  useId,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  Check,
  ChevronDown,
  ClipboardList,
  MessageCircle,
  Pencil,
  RefreshCw,
  ShoppingBag,
  UserRoundPlus,
} from "lucide-react";
import { toast } from "sonner";
import KpiCard from "@/components/KpiCard";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { linkWhatsAppComTexto } from "@/lib/faixasCrm";
import {
  competenciaIso,
  fmtDate,
  fmtDateTime,
  fmtNum,
  fmtPct,
  pct,
} from "@/lib/format";
import { primeiroNome } from "@/lib/mensagensCrm";
import { trpc, type RouterOutputs } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import {
  formatarTelefone,
  normalizarTelefone,
} from "@shared/campanhas-whatsapp";
import { REFERRAL_SCRIPT_MAX_LENGTH } from "@shared/crm-referral-scripts";
import {
  normalizeReferralPhone,
  REFERRAL_NAME_MAX_LENGTH,
} from "@shared/crm-referrals";

type Customer = RouterOutputs["crmReferrals"]["list"]["customers"][number];
type Outcome = NonNullable<Customer["request"]>["outcome"];
type ReferralScript =
  RouterOutputs["crmReferrals"]["listScripts"]["scripts"][number];
type OpenWhatsApp = (
  phone: string,
  contactName: Customer["contactName"],
  sender: string
) => void;

const actionClass =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-md border border-input px-3 py-2 text-sm font-medium hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 disabled:cursor-not-allowed";
const primaryActionClass = cn(
  actionClass,
  "border-primary bg-primary text-primary-foreground hover:bg-primary/90"
);
const inputClass =
  "min-h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-destructive";
const pageSize = 20;

const whatsappSenders = [
  { name: "Júlia", article: "a" },
  { name: "Álvaro", article: "o" },
];

const whatsappOpeners = [
  "Gravei um áudio rápido e direto. Queria conversar com você sobre um assunto importante.",
  "Tenho um assunto pra conversar com você e expliquei tudo num áudio curtinho.",
  "Queria te falar de um assunto rapidinho. Gravei um áudio pra explicar melhor.",
  "Separei um minutinho pra gravar um áudio sobre um assunto que queria te contar.",
  "Posso te mandar um áudio curto? Queria conversar com você sobre um assunto importante.",
  "Queria compartilhar uma ideia com você. Contei um pouco mais num áudio rápido.",
  "Gravei um áudio pra te explicar o motivo do meu contato. É bem rapidinho.",
  "Queria trocar uma ideia com você e deixei o contexto num áudio curto.",
  "Queria te fazer um pedido rápido e gravei um áudio pra explicar do que se trata.",
  "Tem um assunto que eu queria tratar com você. Expliquei o motivo num áudio curtinho.",
];

function currentMonth() {
  const now = new Date();
  return competenciaIso(now.getFullYear(), now.getMonth() + 1);
}

function formatEventDate(value: string) {
  return fmtDate(
    /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00` : value
  );
}

function customerStatus(request: Customer["request"]) {
  if (!request) return "A solicitar";
  if (request.outcome === "pending") return "Aguardando resposta";
  if (request.outcome === "none") return "Sem indicação";
  const count = request.referrals.length;
  return count === 1
    ? "1 indicação recebida"
    : `${fmtNum(count)} indicações recebidas`;
}

function CustomerRow({
  customer,
  month,
  openWhatsApp,
}: {
  customer: Customer;
  month: string;
  openWhatsApp: OpenWhatsApp;
}) {
  const {
    key,
    company,
    contactName,
    lastSeller,
    phone,
    kind,
    eventDate,
    request,
    referralHistory,
  } = customer;
  const utils = trpc.useUtils();
  const [referralOpen, setReferralOpen] = useState(false);
  const [referralError, setReferralError] = useState("");
  const cooldownId = useId();
  const blockedUntil = referralHistory?.blockedUntil;
  const record = trpc.crmReferrals.record.useMutation({
    onSuccess: async (_, input) => {
      if (input.outcome === "received") setReferralOpen(false);
      await utils.crmReferrals.list.invalidate();
      const confirmation = {
        pending: "Pedido de indicação registrado.",
        none: "Retorno registrado.",
        received: "Indicação registrada.",
      };
      toast.success(confirmation[input.outcome]);
    },
    onError: error => toast.error(error.message),
  });
  const refresh = trpc.crmReferrals.refreshCustomer.useMutation({
    onSuccess: async () => {
      await utils.crmReferrals.list.invalidate();
      toast.success("Cadastro consultado no MubiSys.");
    },
    onError: error => toast.error(error.message),
  });

  const customerPhone = normalizarTelefone(phone);

  function changeReferralOpen(open: boolean) {
    if (record.isPending) return;
    setReferralError("");
    record.reset();
    setReferralOpen(open);
  }

  function submitReferral(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (record.isPending) return;
    const fields = new FormData(event.currentTarget);
    const customerName = String(fields.get("customerName") ?? "").trim();
    const phone = normalizeReferralPhone(String(fields.get("phone") ?? ""));
    if (!customerName || !phone) {
      setReferralError(
        !customerName
          ? "Informe o nome do indicado."
          : "Informe um telefone válido com DDD."
      );
      return;
    }
    setReferralError("");
    record.mutate({
      month,
      customerKey: key,
      outcome: "received",
      customerName,
      phone,
    });
  }

  return (
    <li
      className="px-4 py-4 sm:px-5"
      aria-busy={record.isPending || refresh.isPending}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 basis-52 space-y-1">
          <h4 className="break-words font-semibold">{company}</h4>
          <p className="break-words text-sm text-muted-foreground">
            {contactName || "Contato sem nome"} ·{" "}
            {customerPhone
              ? formatarTelefone(customerPhone)
              : "Sem telefone válido"}
          </p>
          <p className="break-words text-sm text-muted-foreground">
            Último vendedor: {lastSeller ?? "Não identificado"}
          </p>
          <p className="text-sm text-muted-foreground">
            {kind === "purchase" ? "Compra" : "Cotação"} em{" "}
            {formatEventDate(eventDate)}
            {request && ` · Pedido em ${fmtDate(request.requestedAt)}`}
          </p>
          <p
            className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs font-medium"
            role="status"
          >
            {request && <Check className="size-3.5" aria-hidden="true" />}
            {record.isPending
              ? "Salvando…"
              : blockedUntil && !request
                ? "Em espera"
                : customerStatus(request)}
          </p>
          {referralHistory && (
            <div className="pt-1 text-sm">
              <p className="font-medium">
                {referralHistory.count === 1
                  ? "Já fez 1 indicação"
                  : `Já fez ${fmtNum(referralHistory.count)} indicações`}
                {` · Última indicação em ${fmtDate(referralHistory.lastReferralAt)}`}
              </p>
              {blockedUntil && (
                <p
                  id={cooldownId}
                  className="text-amber-800 dark:text-amber-300"
                >
                  Novo pedido liberado em {fmtDateTime(blockedUntil)}.
                </p>
              )}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {customerPhone && (
            <DropdownMenu>
              <DropdownMenuTrigger
                className={actionClass}
                aria-label={`WhatsApp de ${company}`}
                aria-describedby={blockedUntil ? cooldownId : undefined}
                disabled={!!blockedUntil}
              >
                <MessageCircle className="size-4" aria-hidden="true" /> WhatsApp
                <ChevronDown className="size-4" aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuLabel>Apresentar-se como</DropdownMenuLabel>
                {whatsappSenders.map(({ name, article }) => (
                  <DropdownMenuItem
                    key={name}
                    disabled={!!blockedUntil}
                    onSelect={() =>
                      openWhatsApp(
                        customerPhone,
                        contactName,
                        `${article} ${name}`
                      )
                    }
                  >
                    {name}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <button
            type="button"
            className={actionClass}
            disabled={refresh.isPending}
            onClick={() => refresh.mutate({ month, customerKey: key })}
            aria-label={`Atualizar cadastro de ${company} no MubiSys`}
          >
            <RefreshCw
              className={cn(
                "size-4",
                refresh.isPending && "motion-safe:animate-spin"
              )}
              aria-hidden="true"
            />
            {refresh.isPending ? "Consultando…" : "Atualizar cadastro"}
          </button>
          {!request && (
            <button
              type="button"
              className={primaryActionClass}
              disabled={record.isPending || !!blockedUntil}
              aria-describedby={blockedUntil ? cooldownId : undefined}
              onClick={() =>
                record.mutate({ month, customerKey: key, outcome: "pending" })
              }
            >
              <Check className="size-4" aria-hidden="true" /> Registrar pedido
            </button>
          )}
          <Dialog open={referralOpen} onOpenChange={changeReferralOpen}>
            <DialogTrigger asChild>
              <button
                type="button"
                className={actionClass}
                disabled={record.isPending}
              >
                <UserRoundPlus className="size-4" aria-hidden="true" />{" "}
                Registrar indicação
              </button>
            </DialogTrigger>
            <DialogContent
              className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
              showCloseButton={false}
            >
              <DialogHeader>
                <DialogTitle>Registrar indicação</DialogTitle>
                <DialogDescription>
                  Indicação de {contactName || company}. O telefone será usado
                  para buscar cotações e compras no MubiSys.
                </DialogDescription>
              </DialogHeader>
              <form className="space-y-4" onSubmit={submitReferral} noValidate>
                <label className="block space-y-1 text-sm font-medium">
                  Nome do indicado
                  <Input
                    name="customerName"
                    required
                    maxLength={REFERRAL_NAME_MAX_LENGTH}
                    disabled={record.isPending}
                  />
                </label>
                <label className="block space-y-1 text-sm font-medium">
                  Telefone do indicado
                  <Input
                    name="phone"
                    type="tel"
                    placeholder="DDD e número"
                    required
                    maxLength={32}
                    disabled={record.isPending}
                  />
                </label>
                {(referralError || record.isError) && (
                  <p role="alert" className="text-sm text-destructive">
                    {referralError || record.error?.message}
                  </p>
                )}
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => changeReferralOpen(false)}
                    disabled={record.isPending}
                  >
                    Cancelar
                  </Button>
                  <Button type="submit" disabled={record.isPending}>
                    {record.isPending ? "Salvando…" : "Salvar indicação"}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {request &&
        (request.referrals.length > 0 || request.outcome === "pending") && (
          <details className="group mt-3">
            <summary
              className={cn(
                actionClass,
                "w-fit cursor-pointer list-none [&::-webkit-details-marker]:hidden"
              )}
            >
              {request.referrals.length > 0
                ? "Ver indicações"
                : "Registrar retorno"}
              <ChevronDown
                className="size-4 group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>
            <div className="mt-3 space-y-4 rounded-lg border bg-background p-3 sm:p-4">
              {request.referrals.length > 0 && (
                <ul className="divide-y" aria-label="Indicações recebidas">
                  {request.referrals.map(referral => (
                    <li
                      key={referral.id}
                      className="grid gap-1 py-2 first:pt-0 last:pb-0 md:grid-cols-3 md:gap-3"
                    >
                      <span className="break-words text-sm font-medium">
                        {referral.customerName && `${referral.customerName} · `}
                        {formatarTelefone(referral.phone)}
                      </span>
                      <span className="text-sm text-muted-foreground">
                        {referral.quoteAt
                          ? `Cotou em ${fmtDate(referral.quoteAt)}`
                          : "Sem cotação localizada"}
                      </span>
                      <span className="text-sm text-muted-foreground">
                        {referral.purchaseAt
                          ? `Comprou em ${fmtDate(referral.purchaseAt)}`
                          : "Sem compra localizada"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {request.outcome === "pending" && (
                <button
                  type="button"
                  className={actionClass}
                  disabled={record.isPending}
                  onClick={() =>
                    record.mutate({ month, customerKey: key, outcome: "none" })
                  }
                >
                  Não recebeu indicação
                </button>
              )}
            </div>
          </details>
        )}
      {!referralOpen && record.isError && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {record.error.message}
        </p>
      )}
      {refresh.isError && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {refresh.error.message}
        </p>
      )}
    </li>
  );
}

function CustomerList({
  month,
  title,
  customers,
  openWhatsApp,
}: {
  month: string;
  title: string;
  customers: Customer[];
  openWhatsApp: OpenWhatsApp;
}) {
  const [limit, setLimit] = useState(pageSize);
  const titleId = useId();
  return (
    <section
      className="rounded-xl border bg-card text-card-foreground"
      aria-labelledby={titleId}
    >
      <div className="flex items-center justify-between gap-3 border-b px-4 py-3 sm:px-5">
        <h3 id={titleId} className="font-semibold">
          {title}
        </h3>
        <span
          className="rounded-full bg-muted px-2.5 py-1 text-sm tabular-nums"
          aria-label={`${customers.length} clientes`}
        >
          {fmtNum(customers.length)}
        </span>
      </div>
      {customers.length === 0 ? (
        <p className="px-4 py-5 text-sm text-muted-foreground sm:px-5">
          Nenhum cliente nesta lista com os filtros atuais.
        </p>
      ) : (
        <ul className="divide-y">
          {customers.slice(0, limit).map(customer => (
            <CustomerRow
              key={customer.key}
              customer={customer}
              month={month}
              openWhatsApp={openWhatsApp}
            />
          ))}
        </ul>
      )}
      {limit < customers.length && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 sm:px-5">
          <span className="text-sm text-muted-foreground">
            Mostrando {fmtNum(limit)} de {fmtNum(customers.length)}
          </span>
          <button
            type="button"
            className={actionClass}
            onClick={() => setLimit(limit + pageSize)}
          >
            Mostrar mais clientes
          </button>
        </div>
      )}
    </section>
  );
}

function normalizeSearch(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
}

function matchesSearch(customer: Customer, search: string) {
  if (!search) return true;
  if (
    [customer.company, customer.contactName].some(
      value => value && normalizeSearch(value).includes(search)
    )
  ) {
    return true;
  }
  const digits = search.replace(/\D/g, "");
  if (!digits || !/^[+\d()\s.-]+$/.test(search)) return false;
  const referralPhones =
    customer.request?.referrals.map(item => item.phone) ?? [];
  return [customer.phone, ...referralPhones].some(phone =>
    phone?.replace(/\D/g, "").includes(digits)
  );
}

function EditReferralScript({ script }: { script: ReferralScript }) {
  const utils = trpc.useUtils();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(script.title);
  const [content, setContent] = useState(script.content);
  const save = trpc.crmReferrals.saveScript.useMutation({
    onSuccess: updated => {
      utils.crmReferrals.listScripts.setData(
        undefined,
        data =>
          data && {
            ...data,
            scripts: data.scripts.map(item =>
              item.kind === updated.kind ? updated : item
            ),
          }
      );
      setOpen(false);
      toast.success("Roteiro atualizado.");
    },
  });

  function changeOpen(next: boolean) {
    if (save.isPending) return;
    if (next) {
      setTitle(script.title);
      setContent(script.content);
      save.reset();
    }
    setOpen(next);
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={`Editar roteiro ${script.title}`}
        >
          <Pencil aria-hidden="true" /> Editar roteiro
        </Button>
      </DialogTrigger>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl"
        showCloseButton={false}
      >
        <DialogHeader>
          <DialogTitle>Editar roteiro</DialogTitle>
          <DialogDescription>
            O roteiro atualizado ficará disponível para a equipe.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={event => {
            event.preventDefault();
            if (!save.isPending && title.trim() && content.trim()) {
              save.mutate({ kind: script.kind, title, content });
            }
          }}
        >
          <label className="block space-y-1 text-sm font-medium">
            Título do roteiro
            <Input
              required
              maxLength={128}
              value={title}
              onChange={event => setTitle(event.target.value)}
              disabled={save.isPending}
            />
          </label>
          <label className="block space-y-1 text-sm font-medium">
            Texto do roteiro
            <Textarea
              required
              maxLength={REFERRAL_SCRIPT_MAX_LENGTH}
              className="h-48 max-h-[40dvh] resize-y"
              value={content}
              onChange={event => setContent(event.target.value)}
              disabled={save.isPending}
            />
          </label>
          {save.isError && (
            <p role="alert" className="text-sm text-destructive">
              {save.error.message}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => changeOpen(false)}
              disabled={save.isPending}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={save.isPending || !title.trim() || !content.trim()}
            >
              {save.isPending ? "Salvando…" : "Salvar roteiro"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ReferralScripts() {
  const query = trpc.crmReferrals.listScripts.useQuery(undefined, {
    retry: false,
  });
  const data = query.data;
  return (
    <section className="space-y-3" aria-labelledby="crm-referral-scripts-title">
      <h3 id="crm-referral-scripts-title" className="font-semibold">
        Roteiros de indicação
      </h3>
      {query.isPending && (
        <p role="status" className="text-sm text-muted-foreground">
          Carregando roteiros…
        </p>
      )}
      {query.isError && (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm text-destructive">
            Não foi possível carregar os roteiros.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => query.refetch()}
            disabled={query.isFetching}
          >
            Tentar novamente
          </Button>
        </div>
      )}
      {data && (
        <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
          {data.scripts.map(script => (
            <article
              key={script.kind}
              className="flex flex-col items-start gap-3 rounded-xl border bg-card p-4 text-card-foreground sm:p-5"
            >
              <h4 className="w-full break-words font-semibold">
                {script.title}
              </h4>
              <p className="w-full flex-1 whitespace-pre-wrap break-words text-sm leading-relaxed">
                {script.content}
              </p>
              {data.canEdit && <EditReferralScript script={script} />}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

export function CrmReferrals() {
  const [month, setMonth] = useState(currentMonth);
  const [search, setSearch] = useState("");
  const previousOpener = useRef("");
  const searchQuery = normalizeSearch(useDeferredValue(search));
  const query = trpc.crmReferrals.list.useQuery(
    { month },
    { retry: false, refetchOnWindowFocus: true, staleTime: 30_000 }
  );
  const data = query.data;
  const customers = (data?.customers ?? []).filter(customer =>
    matchesSearch(customer, searchQuery)
  );
  const metrics = [
    {
      label: "Pedidos de indicação",
      value: data?.metrics.requests,
      rateNumerator: data?.metrics.requests,
      rateDenominator: data?.customers.length,
      rateLabel: "dos clientes da carteira receberam pedido",
      emptyLabel: "Sem clientes na carteira",
      icon: MessageCircle,
    },
    {
      label: "Indicações recebidas",
      value: data?.metrics.referrals,
      rateNumerator: data?.metrics.requestsWithReferrals,
      rateDenominator: data?.metrics.requests,
      rateLabel: "dos pedidos geraram indicação",
      emptyLabel: "Sem pedidos registrados",
      icon: UserRoundPlus,
    },
    {
      label: "Indicados que cotaram",
      value: data?.metrics.quoted,
      rateNumerator: data?.metrics.quoted,
      rateDenominator: data?.metrics.referrals,
      rateLabel: "dos indicados cotaram",
      emptyLabel: "Sem indicações recebidas",
      icon: ClipboardList,
    },
    {
      label: "Indicados que compraram",
      value: data?.metrics.purchased,
      rateNumerator: data?.metrics.purchased,
      rateDenominator: data?.metrics.referrals,
      rateLabel: "dos indicados compraram",
      emptyLabel: "Sem indicações recebidas",
      icon: ShoppingBag,
    },
  ];

  const openWhatsApp: OpenWhatsApp = (phone, contactName, sender) => {
    const name = primeiroNome(contactName);
    const greeting = name ? `Oi, ${name}! Aqui` : "Oi, aqui";
    const openers = whatsappOpeners.filter(
      opener => opener !== previousOpener.current
    );
    const opener = openers[Math.floor(Math.random() * openers.length)];
    previousOpener.current = opener;
    const text = `${greeting} é ${sender} da Letreiros Express. ${opener}`;
    window.open(
      linkWhatsAppComTexto(`https://wa.me/${phone}`, text),
      "_blank",
      "noopener,noreferrer"
    );
  };

  return (
    <section className="space-y-4" aria-labelledby="crm-referrals-title">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 id="crm-referrals-title" className="text-xl font-semibold">
            Indicações
          </h2>
          <p className="mt-1 text-sm text-muted-foreground" role="status">
            {data?.lastSyncAt
              ? `Última conferência de cotações e compras no MubiSys em ${fmtDateTime(data.lastSyncAt)}. O rastreio é feito a cada três dias.`
              : "Cotações e compras dos indicados são conferidas no MubiSys a cada três dias."}
          </p>
        </div>
        <label className="w-full text-sm font-medium sm:w-auto">
          Mês da compra ou cotação
          <input
            type="month"
            className={cn(inputClass, "mt-1 block")}
            value={month}
            min="2000-01"
            max={currentMonth()}
            onChange={event => {
              const value = event.target.value;
              if (
                /^20\d{2}-(0[1-9]|1[0-2])$/.test(value) &&
                value <= currentMonth()
              )
                setMonth(value);
            }}
          />
        </label>
      </div>
      {data && (
        <section
          className="space-y-3"
          aria-labelledby="crm-referrals-summary-title"
        >
          <h3 id="crm-referrals-summary-title" className="font-semibold">
            Painel geral
          </h3>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {metrics.map(
              ({
                label,
                value,
                rateNumerator,
                rateDenominator,
                rateLabel,
                emptyLabel,
                icon: Icon,
              }) => (
                <KpiCard
                  key={label}
                  label={label}
                  value={fmtNum(value)}
                  sub={
                    rateDenominator
                      ? `${fmtPct(pct(rateNumerator, rateDenominator))} ${rateLabel}`
                      : emptyLabel
                  }
                  variant="border"
                  color="var(--primary)"
                  icon={<Icon className="size-5" aria-hidden="true" />}
                />
              )
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            Os indicadores acompanham os pedidos da carteira selecionada e
            incluem as cotações e compras confirmadas depois da indicação.
          </p>
        </section>
      )}
      <ReferralScripts />
      {data && (
        <>
          <label className="block max-w-sm text-sm font-medium">
            Buscar empresa, contato ou telefone
            <input
              className={cn(inputClass, "mt-1 block")}
              type="search"
              value={search}
              onChange={event => setSearch(event.target.value)}
            />
          </label>
          <CustomerList
            key={`purchase:${month}:${searchQuery}`}
            title="Compraram no mês"
            month={month}
            openWhatsApp={openWhatsApp}
            customers={customers.filter(
              customer => customer.kind === "purchase"
            )}
          />
          <CustomerList
            key={`quote:${month}:${searchQuery}`}
            title="Só cotaram no mês"
            month={month}
            openWhatsApp={openWhatsApp}
            customers={customers.filter(customer => customer.kind === "quote")}
          />
        </>
      )}
      {!data && query.isPending && (
        <div role="status" className="space-y-4" aria-busy="true">
          <span className="sr-only">Carregando indicações</span>
          <div
            className="grid grid-cols-2 gap-3 lg:grid-cols-4"
            aria-hidden="true"
          >
            {metrics.map(({ label }) => (
              <div
                key={label}
                className="h-24 rounded-xl bg-muted motion-safe:animate-pulse"
              />
            ))}
          </div>
          <div
            className="h-44 rounded-xl bg-muted motion-safe:animate-pulse"
            aria-hidden="true"
          />
        </div>
      )}
      {query.isError && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border p-4">
          <p className="text-sm text-destructive" role="alert">
            {query.error.message}
          </p>
          <button
            type="button"
            className={actionClass}
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            {query.isFetching ? "Carregando…" : "Tentar novamente"}
          </button>
        </div>
      )}
    </section>
  );
}
