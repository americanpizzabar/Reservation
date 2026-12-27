// このファイルは scripts/bundle-migrations.mjs により自動生成されます。直接編集しないでください。
export type BundledMigration = { tag: string; folderMillis: number; hash: string; sql: string[] };

export const bundledMigrations: BundledMigration[] = [
  {
    "tag": "0000_init",
    "folderMillis": 1796568510296,
    "hash": "31f16a96c8c01f9d46451e87b28d4aaea439138ec224c33751968e8231edc2bd",
    "sql": [
      "CREATE TABLE `account` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`account_id` text NOT NULL,\n\t`provider_id` text NOT NULL,\n\t`user_id` text NOT NULL,\n\t`access_token` text,\n\t`refresh_token` text,\n\t`id_token` text,\n\t`access_token_expires_at` integer,\n\t`refresh_token_expires_at` integer,\n\t`scope` text,\n\t`password` text,\n\t`created_at` integer NOT NULL,\n\t`updated_at` integer NOT NULL,\n\tFOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade\n);\n",
      "\nCREATE INDEX `account_user_idx` ON `account` (`user_id`);",
      "\nCREATE TABLE `addons` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`property_id` text NOT NULL,\n\t`name_ja` text NOT NULL,\n\t`name_en` text NOT NULL,\n\t`description_ja` text,\n\t`description_en` text,\n\t`price` integer NOT NULL,\n\t`pricing_type` text DEFAULT 'per_stay' NOT NULL,\n\t`unit_label_ja` text,\n\t`unit_label_en` text,\n\t`max_quantity` integer DEFAULT 1 NOT NULL,\n\t`purposes` text NOT NULL,\n\t`is_active` integer DEFAULT true NOT NULL,\n\t`sort_order` integer DEFAULT 0 NOT NULL,\n\t`created_at` integer NOT NULL,\n\tFOREIGN KEY (`property_id`) REFERENCES `properties`(`id`) ON UPDATE no action ON DELETE cascade\n);\n",
      "\nCREATE INDEX `addons_property_idx` ON `addons` (`property_id`);",
      "\nCREATE TABLE `booking_guests` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`booking_id` text NOT NULL,\n\t`is_primary` integer DEFAULT false NOT NULL,\n\t`full_name` text NOT NULL,\n\t`email` text,\n\t`phone` text,\n\t`address` text NOT NULL,\n\t`occupation` text NOT NULL,\n\t`nationality` text DEFAULT 'JP' NOT NULL,\n\t`has_japanese_address` integer DEFAULT true NOT NULL,\n\t`passport_number` text,\n\t`passport_image_r2_key` text,\n\t`created_at` integer NOT NULL,\n\tFOREIGN KEY (`booking_id`) REFERENCES `bookings`(`id`) ON UPDATE no action ON DELETE cascade\n);\n",
      "\nCREATE INDEX `booking_guests_booking_idx` ON `booking_guests` (`booking_id`);",
      "\nCREATE TABLE `bookings` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`booking_code` text NOT NULL,\n\t`access_token` text NOT NULL,\n\t`property_id` text NOT NULL,\n\t`purpose` text DEFAULT 'stay' NOT NULL,\n\t`check_in` text NOT NULL,\n\t`check_out` text NOT NULL,\n\t`nights` integer NOT NULL,\n\t`adults` integer NOT NULL,\n\t`children` integer DEFAULT 0 NOT NULL,\n\t`accommodation_total` integer NOT NULL,\n\t`cleaning_fee` integer NOT NULL,\n\t`addons_total` integer DEFAULT 0 NOT NULL,\n\t`tax_total` integer DEFAULT 0 NOT NULL,\n\t`grand_total` integer NOT NULL,\n\t`consumption_tax_included` integer DEFAULT 0 NOT NULL,\n\t`currency` text DEFAULT 'JPY' NOT NULL,\n\t`selected_addons` text NOT NULL,\n\t`price_breakdown` text,\n\t`payment_method` text DEFAULT 'stripe' NOT NULL,\n\t`stripe_payment_intent_id` text,\n\t`stripe_fee` integer,\n\t`net_amount` integer,\n\t`paid_at` integer,\n\t`status` text DEFAULT 'pending_payment' NOT NULL,\n\t`payment_status` text DEFAULT 'unpaid' NOT NULL,\n\t`refund_amount` integer DEFAULT 0 NOT NULL,\n\t`cancelled_at` integer,\n\t`cancellation_reason` text,\n\t`hold_expires_at` integer,\n\t`external_booking_id` text,\n\t`channel_push_status` text DEFAULT 'pending' NOT NULL,\n\t`locale` text DEFAULT 'ja' NOT NULL,\n\t`guest_name` text NOT NULL,\n\t`guest_email` text NOT NULL,\n\t`guest_phone` text,\n\t`special_requests` text,\n\t`checkin_pin` text,\n\t`confirmation_email_sent_at` integer,\n\t`created_at` integer NOT NULL,\n\t`updated_at` integer NOT NULL,\n\tFOREIGN KEY (`property_id`) REFERENCES `properties`(`id`) ON UPDATE no action ON DELETE no action\n);\n",
      "\nCREATE UNIQUE INDEX `bookings_booking_code_unique` ON `bookings` (`booking_code`);",
      "\nCREATE UNIQUE INDEX `bookings_stripe_payment_intent_id_unique` ON `bookings` (`stripe_payment_intent_id`);",
      "\nCREATE INDEX `bookings_property_checkin_idx` ON `bookings` (`property_id`,`check_in`);",
      "\nCREATE INDEX `bookings_status_idx` ON `bookings` (`status`);",
      "\nCREATE TABLE `daily_inventory_rates` (\n\t`property_id` text NOT NULL,\n\t`date` text NOT NULL,\n\t`is_available` integer DEFAULT true NOT NULL,\n\t`ical_blocked` integer DEFAULT false NOT NULL,\n\t`owner_blocked` integer DEFAULT false NOT NULL,\n\t`min_nights` integer,\n\t`synced_price` integer,\n\t`override_price` integer,\n\t`source` text,\n\t`hold_booking_id` text,\n\t`hold_expires_at` integer,\n\t`booking_id` text,\n\t`updated_at` integer NOT NULL,\n\tPRIMARY KEY(`property_id`, `date`),\n\tFOREIGN KEY (`property_id`) REFERENCES `properties`(`id`) ON UPDATE no action ON DELETE cascade\n);\n",
      "\nCREATE INDEX `daily_inventory_booking_idx` ON `daily_inventory_rates` (`booking_id`);",
      "\nCREATE INDEX `daily_inventory_hold_idx` ON `daily_inventory_rates` (`hold_booking_id`);",
      "\nCREATE TABLE `inquiries` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`property_id` text,\n\t`purpose` text NOT NULL,\n\t`name` text NOT NULL,\n\t`company` text,\n\t`email` text NOT NULL,\n\t`phone` text,\n\t`preferred_date` text,\n\t`message` text NOT NULL,\n\t`locale` text DEFAULT 'ja' NOT NULL,\n\t`status` text DEFAULT 'new' NOT NULL,\n\t`created_at` integer NOT NULL,\n\tFOREIGN KEY (`property_id`) REFERENCES `properties`(`id`) ON UPDATE no action ON DELETE set null\n);\n",
      "\nCREATE TABLE `properties` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`slug` text NOT NULL,\n\t`name` text NOT NULL,\n\t`tagline_ja` text,\n\t`tagline_en` text,\n\t`description_ja` text,\n\t`description_en` text,\n\t`location_ja` text,\n\t`location_en` text,\n\t`entity_name` text NOT NULL,\n\t`entity_type` text DEFAULT 'individual' NOT NULL,\n\t`invoice_registration_number` text,\n\t`issue_qualified_invoice` integer DEFAULT false NOT NULL,\n\t`license_type` text DEFAULT 'minpaku' NOT NULL,\n\t`license_number` text,\n\t`address` text NOT NULL,\n\t`address_en` text,\n\t`latitude` real,\n\t`longitude` real,\n\t`max_guests` integer NOT NULL,\n\t`bedrooms` integer DEFAULT 1 NOT NULL,\n\t`beds` integer DEFAULT 1 NOT NULL,\n\t`bathrooms` integer DEFAULT 1 NOT NULL,\n\t`check_in_time` text DEFAULT '15:00' NOT NULL,\n\t`check_out_time` text DEFAULT '11:00' NOT NULL,\n\t`base_cleaning_fee` integer DEFAULT 0 NOT NULL,\n\t`synced_cleaning_fee` integer,\n\t`direct_rate_multiplier` real DEFAULT 1 NOT NULL,\n\t`fallback_weekday_price` integer NOT NULL,\n\t`fallback_weekend_price` integer NOT NULL,\n\t`min_nights_default` integer DEFAULT 1 NOT NULL,\n\t`lodging_tax_per_person_night` integer DEFAULT 0 NOT NULL,\n\t`consumption_tax_mode` text DEFAULT 'inclusive' NOT NULL,\n\t`cancellation_policy` text NOT NULL,\n\t`amenities` text NOT NULL,\n\t`feature_tags_ja` text NOT NULL,\n\t`feature_tags_en` text NOT NULL,\n\t`house_rules_ja` text,\n\t`house_rules_en` text,\n\t`checkin_guide_ja` text,\n\t`checkin_guide_en` text,\n\t`access_ja` text,\n\t`access_en` text,\n\t`studio_info_ja` text,\n\t`studio_info_en` text,\n\t`showroom_info_ja` text,\n\t`showroom_info_en` text,\n\t`contact_email` text,\n\t`sync_provider` text DEFAULT 'airbnb_mirror' NOT NULL,\n\t`external_property_id` text,\n\t`airbnb_ical_url` text,\n\t`ical_export_token` text NOT NULL,\n\t`last_rates_sync_at` integer,\n\t`last_ical_sync_at` integer,\n\t`is_published` integer DEFAULT false NOT NULL,\n\t`is_sample` integer DEFAULT false NOT NULL,\n\t`sort_order` integer DEFAULT 0 NOT NULL,\n\t`created_at` integer NOT NULL,\n\t`updated_at` integer NOT NULL\n);\n",
      "\nCREATE UNIQUE INDEX `properties_slug_unique` ON `properties` (`slug`);",
      "\nCREATE TABLE `property_media` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`property_id` text NOT NULL,\n\t`r2_key` text,\n\t`url` text NOT NULL,\n\t`media_type` text DEFAULT 'image' NOT NULL,\n\t`category` text DEFAULT 'exterior' NOT NULL,\n\t`sort_order` integer DEFAULT 0 NOT NULL,\n\t`is_hero` integer DEFAULT false NOT NULL,\n\t`alt_ja` text,\n\t`alt_en` text,\n\t`created_at` integer NOT NULL,\n\tFOREIGN KEY (`property_id`) REFERENCES `properties`(`id`) ON UPDATE no action ON DELETE cascade\n);\n",
      "\nCREATE INDEX `property_media_property_idx` ON `property_media` (`property_id`,`sort_order`);",
      "\nCREATE TABLE `session` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`expires_at` integer NOT NULL,\n\t`token` text NOT NULL,\n\t`created_at` integer NOT NULL,\n\t`updated_at` integer NOT NULL,\n\t`ip_address` text,\n\t`user_agent` text,\n\t`user_id` text NOT NULL,\n\tFOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade\n);\n",
      "\nCREATE UNIQUE INDEX `session_token_unique` ON `session` (`token`);",
      "\nCREATE INDEX `session_user_idx` ON `session` (`user_id`);",
      "\nCREATE TABLE `sync_logs` (\n\t`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,\n\t`property_id` text,\n\t`provider` text NOT NULL,\n\t`sync_type` text NOT NULL,\n\t`status` text NOT NULL,\n\t`message` text,\n\t`duration_ms` integer,\n\t`executed_at` integer NOT NULL\n);\n",
      "\nCREATE INDEX `sync_logs_executed_idx` ON `sync_logs` (`executed_at`);",
      "\nCREATE INDEX `sync_logs_property_idx` ON `sync_logs` (`property_id`);",
      "\nCREATE TABLE `user` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`name` text NOT NULL,\n\t`email` text NOT NULL,\n\t`email_verified` integer DEFAULT false NOT NULL,\n\t`image` text,\n\t`created_at` integer NOT NULL,\n\t`updated_at` integer NOT NULL\n);\n",
      "\nCREATE UNIQUE INDEX `user_email_unique` ON `user` (`email`);",
      "\nCREATE TABLE `verification` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`identifier` text NOT NULL,\n\t`value` text NOT NULL,\n\t`expires_at` integer NOT NULL,\n\t`created_at` integer NOT NULL,\n\t`updated_at` integer NOT NULL\n);\n",
      "\nCREATE INDEX `verification_identifier_idx` ON `verification` (`identifier`);"
    ]
  },
  {
    "tag": "0001_min_nights_override",
    "folderMillis": 1796847356546,
    "hash": "c7716d3bc8a86d06fcc4bc3353c9c4fb271c3341aba19ef34e43121cd3969d0e",
    "sql": [
      "ALTER TABLE `daily_inventory_rates` ADD `min_nights_override` integer;",
      "\n-- デモ用の疑似同期データが生成していた最低泊数（土曜・祝前日など2泊）を消去\nUPDATE `daily_inventory_rates` SET `min_nights` = NULL WHERE `source` = 'mock';"
    ]
  },
  {
    "tag": "0002_operator_details",
    "folderMillis": 1798230065553,
    "hash": "f6eead4b02d5fa9b683e8432c5da1729df755869caaf7718a5f2b4c774e59875",
    "sql": [
      "ALTER TABLE `properties` ADD `entity_name_en` text;",
      "\nALTER TABLE `properties` ADD `entity_address` text;",
      "\nALTER TABLE `properties` ADD `entity_address_en` text;",
      "\nALTER TABLE `properties` ADD `entity_phone` text;",
      "\nALTER TABLE `properties` ADD `entity_representative` text;"
    ]
  },
  {
    "tag": "0003_beds24",
    "folderMillis": 1798274865422,
    "hash": "1af0e3d80e01dd1af88b8e2cb26bb9828ff6c54826008be261e4780cd198b485",
    "sql": [
      "CREATE TABLE `channel_connections` (\n\t`id` text PRIMARY KEY NOT NULL,\n\t`refresh_token_enc` text,\n\t`access_token_enc` text,\n\t`access_token_expires_at` integer,\n\t`account` text,\n\t`connected_at` integer,\n\t`last_error` text,\n\t`last_webhook_at` integer,\n\t`created_at` integer NOT NULL,\n\t`updated_at` integer NOT NULL\n);\n",
      "\nALTER TABLE `bookings` ADD `channel_push_attempted_at` integer;",
      "\nALTER TABLE `bookings` ADD `channel_issue` text;",
      "\nALTER TABLE `bookings` ADD `finalize_lease_until` integer;",
      "\nALTER TABLE `daily_inventory_rates` ADD `max_nights` integer;",
      "\nALTER TABLE `daily_inventory_rates` ADD `no_check_in` integer DEFAULT false NOT NULL;",
      "\nALTER TABLE `daily_inventory_rates` ADD `no_check_out` integer DEFAULT false NOT NULL;",
      "\nALTER TABLE `daily_inventory_rates` ADD `channel_blackout` integer DEFAULT false NOT NULL;",
      "\nALTER TABLE `properties` ADD `beds24_settings` text;",
      "\nALTER TABLE `properties` ADD `beds24_status` text;",
      "\nALTER TABLE `properties` ADD `channel_sync_requested_at` integer;"
    ]
  },
  {
    "tag": "0004_booking_safety",
    "folderMillis": 1798311097593,
    "hash": "6b6da105b335cb8b6e1a7095641b86d54b6ca3269145c6467490725ef515b1fd",
    "sql": [
      "CREATE TABLE `rate_limits` (\n\t`key` text PRIMARY KEY NOT NULL,\n\t`count` integer NOT NULL,\n\t`reset_at` integer NOT NULL\n);\n",
      "\nALTER TABLE `bookings` ADD `refund_pending_since` integer;",
      "\nALTER TABLE `bookings` ADD `cancellation_policy` text;",
      "\nALTER TABLE `bookings` ADD `owner_notified_at` integer;",
      "\nALTER TABLE `bookings` ADD `not_completed_email_sent_at` integer;",
      "\nALTER TABLE `bookings` ADD `client_key` text;",
      "\nALTER TABLE `daily_inventory_rates` ADD `price_synced_at` integer;"
    ]
  },
  {
    "tag": "0005_check_out_10",
    "folderMillis": 1798343361973,
    "hash": "e026511148cd67c1bb9540241c2b4d016729b4a4ed7e12710b822e8fd113cb7f",
    "sql": [
      "-- LUMINA FUJI のチェックアウトを 11:00 から 10:00 に変更（管理画面で別の時刻にしてある場合は変えない）\nUPDATE `properties` SET `check_out_time` = '10:00', `updated_at` = CAST(unixepoch('subsec') * 1000 AS INTEGER) WHERE `slug` = 'lumina-fuji' AND `check_out_time` = '11:00';\n"
    ]
  },
  {
    "tag": "0006_stay_times",
    "folderMillis": 1798363268223,
    "hash": "735515f7b49b7e842129a27ea29216a4da2543d2b087259a8af4df7cb0b71a13",
    "sql": [
      "ALTER TABLE `addons` ADD `kind` text DEFAULT 'extra' NOT NULL;",
      "\nALTER TABLE `addons` ADD `max_minutes` integer;",
      "\nCREATE UNIQUE INDEX `addons_property_kind_uq` ON `addons` (`property_id`,`kind`) WHERE \"addons\".\"kind\" <> 'extra';",
      "\nALTER TABLE `bookings` ADD `check_in_time` text;",
      "\nALTER TABLE `bookings` ADD `check_out_time` text;",
      "\n-- 初期データのアーリーチェックイン・レイトチェックアウトを、時刻を設定できる形に変える（料金と販売状況はそのまま。名称を変えてある場合は触らない）\nUPDATE `addons` SET `kind` = 'early_check_in', `max_minutes` = 120, `name_ja` = 'アーリーチェックイン', `name_en` = 'Early check-in', `description_ja` = NULL, `description_en` = NULL, `max_quantity` = 1, `pricing_type` = 'per_stay' WHERE `id` = 'addon_lumina-fuji_early' AND `name_ja` = 'アーリーチェックイン（13:00〜）';",
      "\nUPDATE `addons` SET `kind` = 'late_check_out', `max_minutes` = 180, `name_ja` = 'レイトチェックアウト', `name_en` = 'Late check-out', `description_ja` = NULL, `description_en` = NULL, `max_quantity` = 1, `pricing_type` = 'per_stay' WHERE `id` = 'addon_lumina-fuji_late' AND `name_ja` = 'レイトチェックアウト（〜13:00）';",
      "\n-- 案内文に直接書いてあった時刻を、予約ごとの時刻と食い違わない書き方に変える\nUPDATE `properties` SET `checkin_guide_ja` = replace(`checkin_guide_ja`, '15:00以降に暗証番号を入力', 'チェックイン時刻以降に暗証番号を入力'), `checkin_guide_en` = replace(`checkin_guide_en`, 'enter it at the door from 15:00.', 'enter it at the door from your check-in time.') WHERE `slug` = 'lumina-fuji';",
      "\n-- すでに入っている予約に、いまの時刻を記録する\nUPDATE `bookings` SET `check_in_time` = (SELECT `check_in_time` FROM `properties` WHERE `properties`.`id` = `bookings`.`property_id`), `check_out_time` = (SELECT `check_out_time` FROM `properties` WHERE `properties`.`id` = `bookings`.`property_id`) WHERE `check_in_time` IS NULL;\n"
    ]
  }
];
