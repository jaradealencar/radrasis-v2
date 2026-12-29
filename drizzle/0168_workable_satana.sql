CREATE TABLE "pcp_processos_precificacao" (
	"id" serial PRIMARY KEY NOT NULL,
	"pcpProcessoId" integer NOT NULL,
	"precificacaoCentro" varchar(128) NOT NULL,
	"precificacaoProcesso" varchar(128) NOT NULL,
	"sequencia" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pcp_processos_precificacao" ADD CONSTRAINT "pcp_processos_precificacao_pcpProcessoId_pcp_processos_id_fk" FOREIGN KEY ("pcpProcessoId") REFERENCES "public"."pcp_processos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pcp_processos_precificacao_processo_idx" ON "pcp_processos_precificacao" USING btree ("pcpProcessoId","sequencia");--> statement-breakpoint
CREATE UNIQUE INDEX "pcp_processos_precificacao_vinculo_uidx" ON "pcp_processos_precificacao" USING btree ("pcpProcessoId","precificacaoCentro","precificacaoProcesso");
--> statement-breakpoint
INSERT INTO "pcp_processos_precificacao" ("pcpProcessoId", "precificacaoCentro", "precificacaoProcesso", "sequencia")
SELECT "id", "precificacaoCentro", "precificacaoProcesso", 0
FROM "pcp_processos"
WHERE "precificacaoCentro" IS NOT NULL AND "precificacaoProcesso" IS NOT NULL
ON CONFLICT ("pcpProcessoId", "precificacaoCentro", "precificacaoProcesso") DO NOTHING;
