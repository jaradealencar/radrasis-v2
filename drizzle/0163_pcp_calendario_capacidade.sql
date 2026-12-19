CREATE TABLE "producao_capacidades_setor" (
	"id" serial PRIMARY KEY NOT NULL,
	"setorNome" varchar(128) NOT NULL,
	"capacidadeDia" numeric(14, 4) DEFAULT '0' NOT NULL,
	"unidade" varchar(24) NOT NULL,
	"atualizadoPor" varchar(128),
	"atualizadoEm" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "producao_capacidades_setor_setorNome_unique" UNIQUE("setorNome")
);
--> statement-breakpoint
ALTER TABLE "producao_ordens" ADD COLUMN "mubisysOsId" integer;--> statement-breakpoint
ALTER TABLE "producao_setores" ADD COLUMN "cargaPrevista" numeric(14, 4) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "producao_setores" ADD COLUMN "cargaUnidade" varchar(24) DEFAULT 'un' NOT NULL;--> statement-breakpoint
ALTER TABLE "producao_setores" ADD COLUMN "cargaFonte" varchar(32) DEFAULT 'pendente' NOT NULL;--> statement-breakpoint
ALTER TABLE "producao_setores" ADD COLUMN "cargaManual" boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE "producao_setores" SET "cargaUnidade" = CASE "setorNome"
	WHEN 'projeto' THEN 'projeto'
	WHEN 'corte_router' THEN 'm²'
	WHEN 'corte_laser_co2' THEN 'm²'
	WHEN 'corte_laser' THEN 'm²'
	WHEN 'dobra_perfil' THEN 'm'
	WHEN 'solda' THEN 'm'
	WHEN 'pintura' THEN 'peças'
	WHEN 'expedicao' THEN 'caixas'
	WHEN 'impressao_gabarito' THEN 'm²'
	WHEN 'impressao_3d' THEN 'OS'
	WHEN 'impressao_adesivo' THEN 'm²'
	WHEN 'montagem' THEN 'OS'
	ELSE 'un'
END;--> statement-breakpoint
UPDATE "producao_setores" SET "cargaPrevista" = '1', "cargaFonte" = 'regra_os' WHERE "setorNome" = 'projeto';--> statement-breakpoint
UPDATE "producao_setores" SET "cargaPrevista" = '2', "cargaFonte" = 'regra_os' WHERE "setorNome" = 'expedicao';
