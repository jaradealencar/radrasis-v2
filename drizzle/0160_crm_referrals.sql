CREATE TABLE "crm_referral_requests" (
	"id" serial PRIMARY KEY NOT NULL,
	"month" varchar(7) NOT NULL,
	"customer_key" text NOT NULL,
	"company" varchar(256) NOT NULL,
	"contact_name" varchar(256),
	"phone" varchar(32),
	"kind" varchar(8) NOT NULL,
	"event_date" date NOT NULL,
	"mubi_customer_id" integer,
	"requested_by" text,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"outcome" varchar(8) NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "crm_referral_request_kind_check" CHECK ("crm_referral_requests"."kind" in ('purchase', 'quote')),
	CONSTRAINT "crm_referral_request_outcome_check" CHECK ("crm_referral_requests"."outcome" in ('pending', 'none', 'received'))
);
--> statement-breakpoint
CREATE TABLE "crm_referral_sync" (
	"id" integer PRIMARY KEY NOT NULL,
	"last_sync_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "crm_referrals" (
	"id" serial PRIMARY KEY NOT NULL,
	"request_id" integer NOT NULL,
	"phone" varchar(13) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"mubi_customer_id" integer,
	"customer_name" varchar(256),
	"quote_at" timestamp with time zone,
	"purchase_at" timestamp with time zone,
	CONSTRAINT "crm_referrals_phone_check" CHECK ("crm_referrals"."phone" ~ '^55[0-9]{10,11}$')
);
--> statement-breakpoint
ALTER TABLE "historico_os" ADD COLUMN "clienteId" integer;--> statement-breakpoint
ALTER TABLE "mubisys_clientes_cache" ADD COLUMN "referral_contact_name" varchar(256);--> statement-breakpoint
ALTER TABLE "mubisys_clientes_cache" ADD COLUMN "referral_contact_phone" varchar(32);--> statement-breakpoint
ALTER TABLE "crm_referral_requests" ADD CONSTRAINT "crm_referral_requests_requested_by_user_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_referrals" ADD CONSTRAINT "crm_referrals_request_id_crm_referral_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."crm_referral_requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "crm_referral_requests_month_customer_idx" ON "crm_referral_requests" USING btree ("month","customer_key");--> statement-breakpoint
CREATE INDEX "crm_referrals_request_idx" ON "crm_referrals" USING btree ("request_id");--> statement-breakpoint
CREATE UNIQUE INDEX "crm_referrals_phone_idx" ON "crm_referrals" USING btree ("phone");--> statement-breakpoint
CREATE UNIQUE INDEX "crm_referrals_mubi_customer_idx" ON "crm_referrals" USING btree ("mubi_customer_id");