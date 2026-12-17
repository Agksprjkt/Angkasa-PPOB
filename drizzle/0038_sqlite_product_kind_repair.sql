ALTER TABLE `products` ADD `customCategoryId` text REFERENCES `custom_product_categories`(`id`) ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE `products` ADD `productKind` text DEFAULT 'regular' NOT NULL;
--> statement-breakpoint
UPDATE `products` SET `productKind` = 'postpaid' WHERE `category` = 'tagihan';