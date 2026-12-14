CREATE TABLE "push_promotion_campaigns" (
  "id" text PRIMARY KEY NOT NULL,
  "title" text NOT NULL,
  "body" text NOT NULL,
  "url" text NOT NULL,
  "frequency" text NOT NULL CHECK ("frequency" IN ('once', 'daily', 'weekly', 'monthly')),
  "nextRunAt" timestamp with time zone,
  "lastSentAt" timestamp with time zone,
  "sentCount" integer NOT NULL DEFAULT 0,
  "createdAt" timestamp with time zone NOT NULL DEFAULT now(),
  "updatedAt" timestamp with time zone NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX "push_promotion_campaigns_next_run_idx" ON "push_promotion_campaigns" ("nextRunAt");
