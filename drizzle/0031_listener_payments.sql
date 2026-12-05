ALTER TABLE `invoices` ADD `listenerMethod` text;
--> statement-breakpoint
ALTER TABLE `invoices` ADD `listenerEnvironment` text;
--> statement-breakpoint
ALTER TABLE `invoices` ADD `listenerAccount` text;
--> statement-breakpoint
ALTER TABLE `deposits` ADD `listenerMethod` text;
--> statement-breakpoint
ALTER TABLE `deposits` ADD `listenerEnvironment` text;
--> statement-breakpoint
ALTER TABLE `deposits` ADD `listenerAccount` text;
--> statement-breakpoint
ALTER TABLE `deposits` ADD `qrCodeUrl` text;
--> statement-breakpoint
ALTER TABLE `transactions` ADD `paidAt` integer;
--> statement-breakpoint
CREATE UNIQUE INDEX `deposits_pending_manual_payable_unique`
ON `deposits` (`paymentMethodId`, `payableAmount`)
WHERE `status` = 'pending'
  AND `type` IN ('bank_transfer', 'ewallet', 'static_qris')
  AND `paymentMethodId` IS NOT NULL
  AND `payableAmount` IS NOT NULL;
