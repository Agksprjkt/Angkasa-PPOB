CREATE TABLE "voucher_products" (
  "voucherId" text NOT NULL REFERENCES "vouchers"("id") ON DELETE CASCADE,
  "productId" text NOT NULL REFERENCES "products"("id") ON DELETE CASCADE,
  "createdAt" bigint NOT NULL DEFAULT (extract(epoch from now()) * 1000),
  CONSTRAINT "voucher_products_pair_unique" UNIQUE ("voucherId", "productId")
);
CREATE INDEX "voucher_products_voucher_idx" ON "voucher_products" USING btree ("voucherId");
CREATE INDEX "voucher_products_product_idx" ON "voucher_products" USING btree ("productId");