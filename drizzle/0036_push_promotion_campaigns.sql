CREATE TABLE `push_promotion_campaigns` (
  `id` text PRIMARY KEY NOT NULL,
  `title` text NOT NULL,
  `body` text NOT NULL,
  `url` text NOT NULL,
  `frequency` text NOT NULL CHECK (`frequency` IN ('once', 'daily', 'weekly', 'monthly')),
  `nextRunAt` integer,
  `lastSentAt` integer,
  `sentCount` integer NOT NULL DEFAULT 0,
  `createdAt` integer NOT NULL DEFAULT (unixepoch() * 1000),
  `updatedAt` integer NOT NULL DEFAULT (unixepoch() * 1000)
);
--> statement-breakpoint
CREATE INDEX `push_promotion_campaigns_next_run_idx` ON `push_promotion_campaigns` (`nextRunAt`);
