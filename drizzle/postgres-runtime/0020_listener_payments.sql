ALTER TABLE "invoices" ADD COLUMN "listenerMethod" text;
--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "listenerEnvironment" text;
--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "listenerAccount" jsonb;
--> statement-breakpoint
ALTER TABLE "deposits" ADD COLUMN "listenerMethod" text;
--> statement-breakpoint
ALTER TABLE "deposits" ADD COLUMN "listenerEnvironment" text;
--> statement-breakpoint
ALTER TABLE "deposits" ADD COLUMN "listenerAccount" jsonb;
--> statement-breakpoint
ALTER TABLE "deposits" ADD COLUMN "qrCodeUrl" text;
--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "paidAt" bigint;
--> statement-breakpoint
CREATE UNIQUE INDEX "deposits_pending_manual_payable_unique"
ON "deposits" ("paymentMethodId", "payableAmount")
WHERE "status" = 'pending'
  AND "type" IN ('bank_transfer', 'ewallet', 'static_qris')
  AND "paymentMethodId" IS NOT NULL
  AND "payableAmount" IS NOT NULL;
