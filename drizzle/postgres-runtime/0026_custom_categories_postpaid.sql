CREATE TABLE "custom_product_categories" ("id" text PRIMARY KEY NOT NULL, "slug" text NOT NULL UNIQUE, "name" text NOT NULL, "createdAt" timestamp with time zone NOT NULL DEFAULT now(), "updatedAt" timestamp with time zone NOT NULL DEFAULT now());
ALTER TABLE "products" ADD COLUMN "customCategoryId" text REFERENCES "custom_product_categories"("id") ON DELETE SET NULL;
ALTER TABLE "products" ADD COLUMN "productKind" text DEFAULT 'regular' NOT NULL;
UPDATE "products" SET "productKind" = 'postpaid' WHERE "category" = 'tagihan';
