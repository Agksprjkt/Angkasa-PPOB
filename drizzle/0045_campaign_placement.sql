CREATE TRIGGER `promotional_banners_placement_insert_check`
BEFORE INSERT ON `promotional_banners`
WHEN NEW.`placement` NOT IN ('slider', 'marquee', 'popup', 'campaign')
BEGIN
  SELECT RAISE(ABORT, 'invalid promotional banner placement');
END;
--> statement-breakpoint
CREATE TRIGGER `promotional_banners_placement_update_check`
BEFORE UPDATE OF `placement` ON `promotional_banners`
WHEN NEW.`placement` NOT IN ('slider', 'marquee', 'popup', 'campaign')
BEGIN
  SELECT RAISE(ABORT, 'invalid promotional banner placement');
END;