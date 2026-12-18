CREATE TYPE "public"."producao_alerta_tipo" AS ENUM('em_risco', 'atrasado', 'bloqueado', 'dependencia_nao_concluida');--> statement-breakpoint
CREATE TYPE "public"."producao_setor_status" AS ENUM('nao_iniciado', 'em_andamento', 'concluido', 'atrasado', 'bloqueado');--> statement-breakpoint
CREATE TYPE "public"."producao_status_geral" AS ENUM('nao_iniciado', 'em_andamento', 'concluido', 'atrasado');--> statement-breakpoint
CREATE TABLE "feriados" (
	"id" serial PRIMARY KEY NOT NULL,
	"data" date NOT NULL,
	"descricao" varchar(128) NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "feriados_data_unique" UNIQUE("data")
);
--> statement-breakpoint
CREATE TABLE "motivos_atraso" (
	"id" serial PRIMARY KEY NOT NULL,
	"motivo" varchar(256) NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "motivos_atraso_motivo_unique" UNIQUE("motivo")
);
--> statement-breakpoint
CREATE TABLE "producao_alertas" (
	"id" serial PRIMARY KEY NOT NULL,
	"ordemId" integer NOT NULL,
	"setorId" integer,
	"tipoAlerta" "producao_alerta_tipo" NOT NULL,
	"motivo" varchar(256),
	"motivoAtrasoId" integer,
	"descricao" text,
	"resolvido" boolean DEFAULT false NOT NULL,
	"resolvidoEm" timestamp,
	"criadoEm" timestamp DEFAULT now() NOT NULL,
	"atualizadoEm" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "producao_historico_alteracoes" (
	"id" serial PRIMARY KEY NOT NULL,
	"ordemId" integer NOT NULL,
	"setorId" integer,
	"tipoAlteracao" varchar(128) NOT NULL,
	"valorAnterior" text,
	"valorNovo" text,
	"motivo" text,
	"alteradoPor" varchar(128) NOT NULL,
	"criadoEm" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "producao_ordens" (
	"id" serial PRIMARY KEY NOT NULL,
	"osNumero" varchar(32) NOT NULL,
	"clienteNome" varchar(256) NOT NULL,
	"clienteId" varchar(64),
	"descricaoPedido" text,
	"dataEntrada" date NOT NULL,
	"dataPrazo" date NOT NULL,
	"diasUteisTotais" integer NOT NULL,
	"statusGeral" "producao_status_geral" DEFAULT 'nao_iniciado' NOT NULL,
	"temPintura" boolean DEFAULT false NOT NULL,
	"temPvcExpandido" boolean DEFAULT false NOT NULL,
	"temAcrilico" boolean DEFAULT false NOT NULL,
	"temGalvanizado" boolean DEFAULT false NOT NULL,
	"temInox" boolean DEFAULT false NOT NULL,
	"temPerfil" boolean DEFAULT false NOT NULL,
	"temLed" boolean DEFAULT false NOT NULL,
	"temAdesivo" boolean DEFAULT false NOT NULL,
	"temGabarito" boolean DEFAULT false NOT NULL,
	"criadoPor" varchar(128),
	"criadoEm" timestamp DEFAULT now() NOT NULL,
	"atualizadoEm" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "producao_ordens_osNumero_unique" UNIQUE("osNumero")
);
--> statement-breakpoint
CREATE TABLE "producao_setores" (
	"id" serial PRIMARY KEY NOT NULL,
	"ordemId" integer NOT NULL,
	"setorNome" varchar(128) NOT NULL,
	"sequencia" integer NOT NULL,
	"status" "producao_setor_status" DEFAULT 'nao_iniciado' NOT NULL,
	"diasAlocados" integer NOT NULL,
	"dataInicio" date,
	"dataFim" date,
	"dataFimPrevista" date NOT NULL,
	"emRisco" boolean DEFAULT false NOT NULL,
	"dependeDe" varchar(256),
	"atualizadoEm" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "producao_alertas" ADD CONSTRAINT "producao_alertas_ordemId_producao_ordens_id_fk" FOREIGN KEY ("ordemId") REFERENCES "public"."producao_ordens"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "producao_alertas" ADD CONSTRAINT "producao_alertas_setorId_producao_setores_id_fk" FOREIGN KEY ("setorId") REFERENCES "public"."producao_setores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "producao_alertas" ADD CONSTRAINT "producao_alertas_motivoAtrasoId_motivos_atraso_id_fk" FOREIGN KEY ("motivoAtrasoId") REFERENCES "public"."motivos_atraso"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "producao_historico_alteracoes" ADD CONSTRAINT "producao_historico_alteracoes_ordemId_producao_ordens_id_fk" FOREIGN KEY ("ordemId") REFERENCES "public"."producao_ordens"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "producao_historico_alteracoes" ADD CONSTRAINT "producao_historico_alteracoes_setorId_producao_setores_id_fk" FOREIGN KEY ("setorId") REFERENCES "public"."producao_setores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "producao_setores" ADD CONSTRAINT "producao_setores_ordemId_producao_ordens_id_fk" FOREIGN KEY ("ordemId") REFERENCES "public"."producao_ordens"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE TRIGGER motivos_atraso_updatedat_trigger BEFORE UPDATE ON "motivos_atraso" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER producao_ordens_atualizadoem_trigger BEFORE UPDATE ON "producao_ordens" FOR EACH ROW EXECUTE FUNCTION set_atualizado_em();
--> statement-breakpoint
CREATE TRIGGER producao_setores_atualizadoem_trigger BEFORE UPDATE ON "producao_setores" FOR EACH ROW EXECUTE FUNCTION set_atualizado_em();
--> statement-breakpoint
CREATE TRIGGER producao_alertas_atualizadoem_trigger BEFORE UPDATE ON "producao_alertas" FOR EACH ROW EXECUTE FUNCTION set_atualizado_em();
