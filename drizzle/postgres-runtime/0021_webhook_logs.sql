CREATE TABLE "webhook_logs" (
	"id" text PRIMARY KEY NOT NULL,
	"provider" text NOT NULL,
	"eventId" text,
	"eventType" text,
	"outcome" text NOT NULL,
	"httpStatus" integer NOT NULL,
	"detail" text,
	"payload" text,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "webhook_logs_created_idx" ON "webhook_logs" ("createdAt");
