ALTER TABLE `addons` ADD `kind` text DEFAULT 'extra' NOT NULL;--> statement-breakpoint
ALTER TABLE `addons` ADD `max_minutes` integer;--> statement-breakpoint
CREATE UNIQUE INDEX `addons_property_kind_uq` ON `addons` (`property_id`,`kind`) WHERE "addons"."kind" <> 'extra';--> statement-breakpoint
ALTER TABLE `bookings` ADD `check_in_time` text;--> statement-breakpoint
ALTER TABLE `bookings` ADD `check_out_time` text;--> statement-breakpoint
-- 初期データのアーリーチェックイン・レイトチェックアウトを、時刻を設定できる形に変える（料金と販売状況はそのまま。名称を変えてある場合は触らない）
UPDATE `addons` SET `kind` = 'early_check_in', `max_minutes` = 120, `name_ja` = 'アーリーチェックイン', `name_en` = 'Early check-in', `description_ja` = NULL, `description_en` = NULL, `max_quantity` = 1, `pricing_type` = 'per_stay' WHERE `id` = 'addon_lumina-fuji_early' AND `name_ja` = 'アーリーチェックイン（13:00〜）';--> statement-breakpoint
UPDATE `addons` SET `kind` = 'late_check_out', `max_minutes` = 180, `name_ja` = 'レイトチェックアウト', `name_en` = 'Late check-out', `description_ja` = NULL, `description_en` = NULL, `max_quantity` = 1, `pricing_type` = 'per_stay' WHERE `id` = 'addon_lumina-fuji_late' AND `name_ja` = 'レイトチェックアウト（〜13:00）';--> statement-breakpoint
-- 案内文に直接書いてあった時刻を、予約ごとの時刻と食い違わない書き方に変える
UPDATE `properties` SET `checkin_guide_ja` = replace(`checkin_guide_ja`, '15:00以降に暗証番号を入力', 'チェックイン時刻以降に暗証番号を入力'), `checkin_guide_en` = replace(`checkin_guide_en`, 'enter it at the door from 15:00.', 'enter it at the door from your check-in time.') WHERE `slug` = 'lumina-fuji';--> statement-breakpoint
-- すでに入っている予約に、いまの時刻を記録する
UPDATE `bookings` SET `check_in_time` = (SELECT `check_in_time` FROM `properties` WHERE `properties`.`id` = `bookings`.`property_id`), `check_out_time` = (SELECT `check_out_time` FROM `properties` WHERE `properties`.`id` = `bookings`.`property_id`) WHERE `check_in_time` IS NULL;
