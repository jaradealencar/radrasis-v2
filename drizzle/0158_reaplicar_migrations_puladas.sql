-- Reaplica, de forma idempotente, estruturas de migrations que o migrador pulou
-- em produção (o `when` delas era menor que o último recibo gravado em
-- drizzle.__drizzle_migrations). Achado de 10/12/2026: o Guia de Fornecedores
-- falhava por falta de guia_fornecedores_questionarios (0116). Em bancos onde
-- as migrations originais rodaram, tudo aqui é no-op.

-- 0012_talented_union_jack
ALTER TABLE "transportadoras" ADD COLUMN IF NOT EXISTS "googleMapsUrl" varchar(512);--> statement-breakpoint

-- 0116_pink_nebula
DO $$ BEGIN
  CREATE TYPE "public"."guia_fornecedores_questionario_status" AS ENUM('pendente', 'enviado', 'preenchido');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "guia_fornecedores_questionarios" (
	"id" serial PRIMARY KEY NOT NULL,
	"empresa_chave" varchar(256) NOT NULL,
	"empresa_nome" varchar(256) NOT NULL,
	"token" varchar(64) NOT NULL,
	"status" "guia_fornecedores_questionario_status" DEFAULT 'pendente' NOT NULL,
	"logo_url" text,
	"atende_cidades_vizinhas" boolean DEFAULT false NOT NULL,
	"raio_atendimento_km" integer,
	"cidades_atendidas" text,
	"produtos" text,
	"outros_produtos" text,
	"telefone_contato" varchar(32),
	"whatsapp" varchar(32),
	"instagram" varchar(128),
	"site" varchar(256),
	"descricao" text,
	"enviado_em" timestamp,
	"preenchido_em" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "guia_fornecedores_questionarios_empresa_chave_unique" UNIQUE("empresa_chave"),
	CONSTRAINT "guia_fornecedores_questionarios_token_unique" UNIQUE("token")
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "guia_fornecedores_questionarios_token_idx" ON "guia_fornecedores_questionarios" USING btree ("token");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "guia_fornecedores_questionarios_status_idx" ON "guia_fornecedores_questionarios" USING btree ("status");--> statement-breakpoint

-- 0135_steep_psynapse
ALTER TABLE "crm_probabilidade_previsoes" ADD COLUMN IF NOT EXISTS "mubisys_orcamento_id" varchar(32);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_probabilidade_previsoes_mubisys_id_idx" ON "crm_probabilidade_previsoes" USING btree ("mubisys_orcamento_id");
