CREATE TABLE telegram_jobs (id text PRIMARY KEY, kind text NOT NULL, payload text NOT NULL, status text NOT NULL DEFAULT 'pending', attempts integer NOT NULL DEFAULT 0, "availableAt" timestamp with time zone NOT NULL, "leaseUntil" timestamp with time zone, "leaseToken" text, "messageId" text, "lastError" text, "createdAt" timestamp with time zone NOT NULL DEFAULT now());
--> statement-breakpoint
CREATE INDEX telegram_jobs_due ON telegram_jobs(status, "availableAt");
--> statement-breakpoint
CREATE TABLE telegram_actions (id text PRIMARY KEY, "actorId" text NOT NULL, "chatId" text NOT NULL, action text NOT NULL, payload text NOT NULL, "expiresAt" timestamp with time zone NOT NULL, "consumedAt" timestamp with time zone);
--> statement-breakpoint
CREATE TABLE telegram_runtime (id text PRIMARY KEY, "channelId" text NOT NULL);
--> statement-breakpoint
CREATE FUNCTION telegram_success_event() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF NEW.status = 'success' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'success') THEN
INSERT INTO telegram_jobs(id, kind, payload, "availableAt") SELECT 'success:' || NEW.id || ':' || NEW."referenceId", 'success', json_build_object('transactionId', NEW.id, 'referenceId', NEW."referenceId", 'channelId', r."channelId")::text, now() FROM telegram_runtime r WHERE r.id = 'success' ON CONFLICT (id) DO NOTHING;
END IF; RETURN NEW; END; $$;
--> statement-breakpoint
CREATE TRIGGER telegram_success_event AFTER INSERT OR UPDATE OF status ON transactions FOR EACH ROW EXECUTE FUNCTION telegram_success_event();
