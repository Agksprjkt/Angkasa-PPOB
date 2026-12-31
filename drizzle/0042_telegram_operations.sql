CREATE TABLE telegram_jobs (id text PRIMARY KEY, kind text NOT NULL, payload text NOT NULL, status text NOT NULL DEFAULT 'pending', attempts integer NOT NULL DEFAULT 0, "availableAt" integer NOT NULL, "leaseUntil" integer, "leaseToken" text, "messageId" text, "lastError" text, "createdAt" integer NOT NULL DEFAULT (unixepoch() * 1000));
--> statement-breakpoint
CREATE INDEX telegram_jobs_due ON telegram_jobs(status, "availableAt");
--> statement-breakpoint
CREATE TABLE telegram_actions (id text PRIMARY KEY, "actorId" text NOT NULL, "chatId" text NOT NULL, action text NOT NULL, payload text NOT NULL, "expiresAt" integer NOT NULL, "consumedAt" integer);
--> statement-breakpoint
CREATE TABLE telegram_runtime (id text PRIMARY KEY, "channelId" text NOT NULL);
--> statement-breakpoint
CREATE TRIGGER telegram_success_insert AFTER INSERT ON transactions WHEN NEW.status = 'success' BEGIN INSERT OR IGNORE INTO telegram_jobs(id, kind, payload, "availableAt") SELECT 'success:' || NEW.id || ':' || NEW."referenceId", 'success', json_object('transactionId', NEW.id, 'referenceId', NEW.referenceId, 'channelId', r.channelId), (unixepoch() * 1000) FROM telegram_runtime r WHERE r.id = 'success'; END;
--> statement-breakpoint
CREATE TRIGGER telegram_success_update AFTER UPDATE OF status ON transactions WHEN NEW.status = 'success' AND OLD.status != 'success' BEGIN INSERT OR IGNORE INTO telegram_jobs(id, kind, payload, "availableAt") SELECT 'success:' || NEW.id || ':' || NEW."referenceId", 'success', json_object('transactionId', NEW.id, 'referenceId', NEW.referenceId, 'channelId', r.channelId), (unixepoch() * 1000) FROM telegram_runtime r WHERE r.id = 'success'; END;
