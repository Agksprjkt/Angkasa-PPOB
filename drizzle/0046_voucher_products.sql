CREATE TABLE `voucher_products` (
  `voucherId` text NOT NULL REFERENCES `vouchers`(`id`) ON DELETE CASCADE,
  `productId` text NOT NULL REFERENCES `products`(`id`) ON DELETE CASCADE,
  `createdAt` integer NOT NULL DEFAULT (unixepoch() * 1000),
  CONSTRAINT `voucher_products_pair_unique` UNIQUE (`voucherId`, `productId`)
);--> statement-breakpoint
CREATE INDEX `voucher_products_voucher_idx` ON `voucher_products` (`voucherId`);--> statement-breakpoint
CREATE INDEX `voucher_products_product_idx` ON `voucher_products` (`productId`);