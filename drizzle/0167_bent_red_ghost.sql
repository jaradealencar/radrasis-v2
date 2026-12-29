CREATE TABLE "pcp_processos" (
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
