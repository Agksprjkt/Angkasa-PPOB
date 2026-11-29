ALTER TABLE "transactions" ADD COLUMN "pendingAttempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "pendingNotifiedAt" timestamp with time zone;