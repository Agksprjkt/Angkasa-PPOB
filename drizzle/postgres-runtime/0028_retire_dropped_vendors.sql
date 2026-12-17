-- See drizzle/0040_retire_dropped_vendors.sql for why this exists.
DELETE FROM "flash_sale_offers"
WHERE "productId" IN (SELECT "id" FROM "products" WHERE "vendor" NOT IN ('Digiflazz', 'Manual'));
--> statement-breakpoint
DELETE FROM "products" WHERE "vendor" NOT IN ('Digiflazz', 'Manual');
