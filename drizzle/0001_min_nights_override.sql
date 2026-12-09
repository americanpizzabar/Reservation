ALTER TABLE `daily_inventory_rates` ADD `min_nights_override` integer;--> statement-breakpoint
-- デモ用の疑似同期データが生成していた最低泊数（土曜・祝前日など2泊）を消去
UPDATE `daily_inventory_rates` SET `min_nights` = NULL WHERE `source` = 'mock';