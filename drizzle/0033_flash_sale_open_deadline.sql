CREATE TABLE `__new_flash_sale_offers` (
	`id` text PRIMARY KEY NOT NULL,
	`productId` text NOT NULL,
	`title` text NOT NULL,
	`salePrice` integer NOT NULL,
	`startsAt` integer NOT NULL,
	`endsAt` integer,
	`quotaLimit` integer,
	`quantitySold` integer DEFAULT 0 NOT NULL,
	`quantityReserved` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`createdAt` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updatedAt` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "flash_sale_offers_positive_price" CHECK("__new_flash_sale_offers"."salePrice" > 0),
	CONSTRAINT "flash_sale_offers_valid_schedule" CHECK(
      "__new_flash_sale_offers"."endsAt" IS NULL OR "__new_flash_sale_offers"."startsAt" < "__new_flash_sale_offers"."endsAt"
    ),
	CONSTRAINT "flash_sale_offers_valid_quota" CHECK(
      "__new_flash_sale_offers"."quantitySold" >= 0
      AND "__new_flash_sale_offers"."quantityReserved" >= 0
      AND ("__new_flash_sale_offers"."quotaLimit" IS NULL OR "__new_flash_sale_offers"."quotaLimit" >= "__new_flash_sale_offers"."quantitySold" + "__new_flash_sale_offers"."quantityReserved")
    )
);
--> statement-breakpoint
INSERT INTO `__new_flash_sale_offers`("id", "productId", "title", "salePrice", "startsAt", "endsAt", "quotaLimit", "quantitySold", "quantityReserved", "status", "createdAt", "updatedAt") SELECT "id", "productId", "title", "salePrice", "startsAt", "endsAt", "quotaLimit", "quantitySold", "quantityReserved", "status", "createdAt", "updatedAt" FROM `flash_sale_offers`;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
DROP TABLE `flash_sale_offers`;--> statement-breakpoint
ALTER TABLE `__new_flash_sale_offers` RENAME TO `flash_sale_offers`;--> statement-breakpoint
CREATE INDEX `flash_sale_offers_product_schedule_idx` ON `flash_sale_offers` (`productId`,`startsAt`,`endsAt`);--> statement-breakpoint
CREATE INDEX `flash_sale_offers_status_schedule_idx` ON `flash_sale_offers` (`status`,`startsAt`,`endsAt`);--> statement-breakpoint
PRAGMA foreign_keys=ON;