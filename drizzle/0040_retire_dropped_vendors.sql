-- TokoVoucher was removed from the application, but its 10,807 product rows
-- stayed behind: the type says `'Digiflazz' | 'Manual'` while the column is
-- plain text, so nothing enforced the retirement. The admin product list
-- counted them (all 11,155) and the price chips mixed them into every category,
-- even though the storefront only ever served the 314 active Digiflazz rows.
--
-- flash_sale_offers references products with ON DELETE RESTRICT, so its rows go
-- first. bill_inquiries cascades on its own.
DELETE FROM `flash_sale_offers`
WHERE `productId` IN (SELECT `id` FROM `products` WHERE `vendor` NOT IN ('Digiflazz', 'Manual'));
--> statement-breakpoint
DELETE FROM `products` WHERE `vendor` NOT IN ('Digiflazz', 'Manual');
