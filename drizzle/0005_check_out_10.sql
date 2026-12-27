-- LUMINA FUJI のチェックアウトを 11:00 から 10:00 に変更（管理画面で別の時刻にしてある場合は変えない）
UPDATE `properties` SET `check_out_time` = '10:00', `updated_at` = CAST(unixepoch('subsec') * 1000 AS INTEGER) WHERE `slug` = 'lumina-fuji' AND `check_out_time` = '11:00';
