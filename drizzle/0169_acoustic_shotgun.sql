ALTER TABLE "producao_capacidades_setor" ADD COLUMN IF NOT EXISTS "colaboradorPadraoId" varchar(128);--> statement-breakpoint
ALTER TABLE "producao_capacidades_setor" ADD COLUMN IF NOT EXISTS "colaboradorPadraoNome" varchar(160);--> statement-breakpoint
ALTER TABLE "producao_setores" ADD COLUMN IF NOT EXISTS "colaboradorId" varchar(128);--> statement-breakpoint
ALTER TABLE "producao_setores" ADD COLUMN IF NOT EXISTS "colaboradorNome" varchar(160);
