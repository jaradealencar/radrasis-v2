ALTER TABLE "producao_setores" ADD COLUMN "ativo" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "producao_setores" ADD COLUMN "configManual" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "producao_setores" ADD COLUMN "cronogramaManual" boolean DEFAULT false NOT NULL;