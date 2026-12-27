CREATE TABLE IF NOT EXISTS "blog_posts" (
  "id" text PRIMARY KEY NOT NULL,
  "title" text NOT NULL,
  "slug" text NOT NULL,
  "excerpt" text DEFAULT '' NOT NULL,
  "content" text DEFAULT '' NOT NULL,
  "status" text DEFAULT 'draft' NOT NULL,
  "scheduledAt" timestamptz,
  "publishedAt" timestamptz,
  "seoTitle" text DEFAULT '' NOT NULL,
  "seoDescription" text DEFAULT '' NOT NULL,
  "coverFile" text,
  "coverAlt" text DEFAULT '' NOT NULL,
  "categories" text DEFAULT '[]' NOT NULL,
  "tags" text DEFAULT '[]' NOT NULL,
  "authorId" text NOT NULL REFERENCES "user"("id") ON DELETE RESTRICT,
  "createdAt" timestamptz DEFAULT now() NOT NULL,
  "updatedAt" timestamptz DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "blog_posts_slug_uq" ON "blog_posts" ("slug");
CREATE INDEX IF NOT EXISTS "blog_posts_status_schedule_idx" ON "blog_posts" ("status", "scheduledAt");
