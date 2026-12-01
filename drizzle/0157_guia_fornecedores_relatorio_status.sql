CREATE TABLE "guia_fornecedores_relatorio_status" (
	"id" serial PRIMARY KEY NOT NULL,
	"empresa_chave" varchar(256) NOT NULL,
	"mes" integer NOT NULL,
	"ano" integer NOT NULL,
	"mensagem_enviada" boolean DEFAULT false NOT NULL,
	"mensagem_enviada_em" timestamp,
	"mensagem_enviada_por" varchar(128),
	"telefone_validado" varchar(20),
	"whatsapp_telefone_valido" boolean,
	"whatsapp_tem_conta" boolean,
	"whatsapp_numero" varchar(20),
	"whatsapp_fonte" varchar(24),
	"whatsapp_detalhe" varchar(200),
	"whatsapp_verificado_em" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "guia_fornecedores_relatorio_status_mes_empresa_uq" ON "guia_fornecedores_relatorio_status" USING btree ("ano","mes","empresa_chave");--> statement-breakpoint
CREATE INDEX "guia_fornecedores_relatorio_status_telefone_idx" ON "guia_fornecedores_relatorio_status" USING btree ("telefone_validado");