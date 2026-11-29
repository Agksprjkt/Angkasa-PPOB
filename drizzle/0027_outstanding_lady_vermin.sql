ALTER TABLE `transactions` ADD `pendingAttempts` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `transactions` ADD `pendingNotifiedAt` integer;