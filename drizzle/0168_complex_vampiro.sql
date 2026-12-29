CREATE TABLE IF NOT EXISTS "pcp_processos" (
	"id" serial PRIMARY KEY NOT NULL,
	"chave" varchar(128) NOT NULL,
	"nome" varchar(128) NOT NULL,
	"sequencia" integer DEFAULT 0 NOT NULL,
	"padrao" boolean DEFAULT false NOT NULL,
	"precificacaoCentro" varchar(128),
	"precificacaoProcesso" varchar(128),
	"criadoPor" varchar(128),
	"criadoEm" timestamp DEFAULT now() NOT NULL,
	"atualizadoEm" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "pcp_processos_chave_unique" UNIQUE("chave")
);
--> statement-breakpoint
INSERT INTO "pcp_processos" ("chave", "nome", "sequencia", "padrao") VALUES
	('projeto', 'Projeto', 1, true),
	('corte_laser', 'Laser Fibra', 2, true),
	('corte_router', 'Corte Router', 3, true),
	('corte_laser_co2', 'Corte CO₂', 4, true),
	('impressao_adesivo', 'Impressão de adesivo', 5, true),
	('impressao_gabarito', 'Impressão de gabarito', 6, true),
	('dobra_perfil', 'Dobra de perfil', 7, true),
	('solda', 'Solda', 8, true),
	('pintura', 'Pintura', 9, true),
	('montagem', 'Montagem', 10, true),
	('expedicao', 'Despacho', 11, true),
	('impressao_3d', 'Impressão 3D', 12, true)
ON CONFLICT ("chave") DO NOTHING;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "pcp_processos_precificacao" (
	"id" serial PRIMARY KEY NOT NULL,
	"pcpProcessoId" integer NOT NULL,
	"precificacaoCentro" varchar(128) NOT NULL,
	"precificacaoProcesso" varchar(128) NOT NULL,
	"sequencia" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "producao_capacidades_setor" ADD COLUMN IF NOT EXISTS "colaboradorPadraoId" varchar(128);--> statement-breakpoint
ALTER TABLE "producao_capacidades_setor" ADD COLUMN IF NOT EXISTS "colaboradorPadraoNome" varchar(160);--> statement-breakpoint
ALTER TABLE "producao_setores" ADD COLUMN IF NOT EXISTS "colaboradorId" varchar(128);--> statement-breakpoint
ALTER TABLE "producao_setores" ADD COLUMN IF NOT EXISTS "colaboradorNome" varchar(160);--> statement-breakpoint
ALTER TABLE "pcp_processos_precificacao" ADD CONSTRAINT "pcp_processos_precificacao_pcpProcessoId_pcp_processos_id_fk" FOREIGN KEY ("pcpProcessoId") REFERENCES "public"."pcp_processos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "pcp_processos_precificacao_processo_idx" ON "pcp_processos_precificacao" USING btree ("pcpProcessoId","sequencia");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "pcp_processos_precificacao_vinculo_uidx" ON "pcp_processos_precificacao" USING btree ("pcpProcessoId","precificacaoCentro","precificacaoProcesso");
