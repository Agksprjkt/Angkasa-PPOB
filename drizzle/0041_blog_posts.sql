CREATE TABLE `blog_posts` (
  `id` text PRIMARY KEY NOT NULL,
  `title` text NOT NULL,
  `slug` text NOT NULL,
  `excerpt` text DEFAULT '' NOT NULL,
  `content` text DEFAULT '' NOT NULL,
  `status` text DEFAULT 'draft' NOT NULL,
  `scheduledAt` integer,
  `publishedAt` integer,
  `seoTitle` text DEFAULT '' NOT NULL,
  `seoDescription` text DEFAULT '' NOT NULL,
  `coverFile` text,
  `coverAlt` text DEFAULT '' NOT NULL,
  `categories` text DEFAULT '[]' NOT NULL,
  `tags` text DEFAULT '[]' NOT NULL,
  `authorId` text NOT NULL REFERENCES `user`(`id`) ON DELETE RESTRICT,
  `createdAt` integer DEFAULT (unixepoch() * 1000) NOT NULL,
  `updatedAt` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `blog_posts_slug_uq` ON `blog_posts` (`slug`);
--> statement-breakpoint
CREATE INDEX `blog_posts_status_schedule_idx` ON `blog_posts` (`status`, `scheduledAt`);
