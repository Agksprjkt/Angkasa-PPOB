ALTER TABLE "user" ADD COLUMN publicId text;
--> statement-breakpoint
CREATE UNIQUE INDEX "user_publicId_unique" ON "user" (publicId);
--> statement-breakpoint
CREATE TABLE account_id_counter (id integer PRIMARY KEY, next_value integer NOT NULL);
--> statement-breakpoint
INSERT INTO account_id_counter (id, next_value) VALUES (1, 1);
