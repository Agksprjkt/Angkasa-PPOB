ALTER TABLE "flash_sale_offers" ALTER COLUMN "endsAt" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "flash_sale_offers" DROP CONSTRAINT "flash_sale_offers_valid_schedule";--> statement-breakpoint
ALTER TABLE "flash_sale_offers" ADD CONSTRAINT "flash_sale_offers_valid_schedule" CHECK ("flash_sale_offers"."endsAt" IS NULL OR "flash_sale_offers"."startsAt" < "flash_sale_offers"."endsAt");