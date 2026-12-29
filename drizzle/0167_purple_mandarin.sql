ALTER TABLE "producao_capacidades_setor" ADD COLUMN "colaboradorPadraoId" varchar(128);--> statement-breakpoint
ALTER TABLE "producao_capacidades_setor" ADD COLUMN "colaboradorPadraoNome" varchar(160);--> statement-breakpoint
ALTER TABLE "producao_setores" ADD COLUMN "colaboradorId" varchar(128);--> statement-breakpoint
ALTER TABLE "producao_setores" ADD COLUMN "colaboradorNome" varchar(160);