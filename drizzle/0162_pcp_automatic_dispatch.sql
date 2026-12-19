CREATE TABLE "pcp_sincronizacao" (
	"id" integer PRIMARY KEY NOT NULL,
	"implantadoEm" timestamp DEFAULT now() NOT NULL,
	"proximaDataBackfill" date DEFAULT '2000-01-01'::date NOT NULL,
	"backfillConcluidoEm" timestamp,
	"ultimaExecucaoEm" timestamp,
	"ultimaFalha" text,
	"ordensUltimaExecucao" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "producao_ordens" ADD COLUMN "dataFaturamento" date;--> statement-breakpoint
ALTER TABLE "producao_ordens" ADD COLUMN "despachoStatus" varchar(32) DEFAULT 'aguardando_nf' NOT NULL;--> statement-breakpoint
ALTER TABLE "producao_ordens" ADD COLUMN "despachoAutomatico" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "producao_ordens" ADD COLUMN "despachadoEm" timestamp;--> statement-breakpoint
ALTER TABLE "producao_ordens" ADD COLUMN "despachadoPorId" varchar(128);--> statement-breakpoint
ALTER TABLE "producao_ordens" ADD COLUMN "despachadoPorNome" varchar(160);