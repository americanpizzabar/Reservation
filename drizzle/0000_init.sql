CREATE TABLE `account` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`user_id` text NOT NULL,
	`access_token` text,
	`refresh_token` text,
	`id_token` text,
	`access_token_expires_at` integer,
	`refresh_token_expires_at` integer,
	`scope` text,
	`password` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `account_user_idx` ON `account` (`user_id`);--> statement-breakpoint
CREATE TABLE `addons` (
	`id` text PRIMARY KEY NOT NULL,
	`property_id` text NOT NULL,
	`name_ja` text NOT NULL,
	`name_en` text NOT NULL,
	`description_ja` text,
	`description_en` text,
	`price` integer NOT NULL,
	`pricing_type` text DEFAULT 'per_stay' NOT NULL,
	`unit_label_ja` text,
	`unit_label_en` text,
	`max_quantity` integer DEFAULT 1 NOT NULL,
	`purposes` text NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`property_id`) REFERENCES `properties`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `addons_property_idx` ON `addons` (`property_id`);--> statement-breakpoint
CREATE TABLE `booking_guests` (
	`id` text PRIMARY KEY NOT NULL,
	`booking_id` text NOT NULL,
	`is_primary` integer DEFAULT false NOT NULL,
	`full_name` text NOT NULL,
	`email` text,
	`phone` text,
	`address` text NOT NULL,
	`occupation` text NOT NULL,
	`nationality` text DEFAULT 'JP' NOT NULL,
	`has_japanese_address` integer DEFAULT true NOT NULL,
	`passport_number` text,
	`passport_image_r2_key` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`booking_id`) REFERENCES `bookings`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `booking_guests_booking_idx` ON `booking_guests` (`booking_id`);--> statement-breakpoint
CREATE TABLE `bookings` (
	`id` text PRIMARY KEY NOT NULL,
	`booking_code` text NOT NULL,
	`access_token` text NOT NULL,
	`property_id` text NOT NULL,
	`purpose` text DEFAULT 'stay' NOT NULL,
	`check_in` text NOT NULL,
	`check_out` text NOT NULL,
	`nights` integer NOT NULL,
	`adults` integer NOT NULL,
	`children` integer DEFAULT 0 NOT NULL,
	`accommodation_total` integer NOT NULL,
	`cleaning_fee` integer NOT NULL,
	`addons_total` integer DEFAULT 0 NOT NULL,
	`tax_total` integer DEFAULT 0 NOT NULL,
	`grand_total` integer NOT NULL,
	`consumption_tax_included` integer DEFAULT 0 NOT NULL,
	`currency` text DEFAULT 'JPY' NOT NULL,
	`selected_addons` text NOT NULL,
	`price_breakdown` text,
	`payment_method` text DEFAULT 'stripe' NOT NULL,
	`stripe_payment_intent_id` text,
	`stripe_fee` integer,
	`net_amount` integer,
	`paid_at` integer,
	`status` text DEFAULT 'pending_payment' NOT NULL,
	`payment_status` text DEFAULT 'unpaid' NOT NULL,
	`refund_amount` integer DEFAULT 0 NOT NULL,
	`cancelled_at` integer,
	`cancellation_reason` text,
	`hold_expires_at` integer,
	`external_booking_id` text,
	`channel_push_status` text DEFAULT 'pending' NOT NULL,
	`locale` text DEFAULT 'ja' NOT NULL,
	`guest_name` text NOT NULL,
	`guest_email` text NOT NULL,
	`guest_phone` text,
	`special_requests` text,
	`checkin_pin` text,
	`confirmation_email_sent_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`property_id`) REFERENCES `properties`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `bookings_booking_code_unique` ON `bookings` (`booking_code`);--> statement-breakpoint
CREATE UNIQUE INDEX `bookings_stripe_payment_intent_id_unique` ON `bookings` (`stripe_payment_intent_id`);--> statement-breakpoint
CREATE INDEX `bookings_property_checkin_idx` ON `bookings` (`property_id`,`check_in`);--> statement-breakpoint
CREATE INDEX `bookings_status_idx` ON `bookings` (`status`);--> statement-breakpoint
CREATE TABLE `daily_inventory_rates` (
	`property_id` text NOT NULL,
	`date` text NOT NULL,
	`is_available` integer DEFAULT true NOT NULL,
	`ical_blocked` integer DEFAULT false NOT NULL,
	`owner_blocked` integer DEFAULT false NOT NULL,
	`min_nights` integer,
	`synced_price` integer,
	`override_price` integer,
	`source` text,
	`hold_booking_id` text,
	`hold_expires_at` integer,
	`booking_id` text,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`property_id`, `date`),
	FOREIGN KEY (`property_id`) REFERENCES `properties`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `daily_inventory_booking_idx` ON `daily_inventory_rates` (`booking_id`);--> statement-breakpoint
CREATE INDEX `daily_inventory_hold_idx` ON `daily_inventory_rates` (`hold_booking_id`);--> statement-breakpoint
CREATE TABLE `inquiries` (
	`id` text PRIMARY KEY NOT NULL,
	`property_id` text,
	`purpose` text NOT NULL,
	`name` text NOT NULL,
	`company` text,
	`email` text NOT NULL,
	`phone` text,
	`preferred_date` text,
	`message` text NOT NULL,
	`locale` text DEFAULT 'ja' NOT NULL,
	`status` text DEFAULT 'new' NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`property_id`) REFERENCES `properties`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `properties` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`tagline_ja` text,
	`tagline_en` text,
	`description_ja` text,
	`description_en` text,
	`location_ja` text,
	`location_en` text,
	`entity_name` text NOT NULL,
	`entity_type` text DEFAULT 'individual' NOT NULL,
	`invoice_registration_number` text,
	`issue_qualified_invoice` integer DEFAULT false NOT NULL,
	`license_type` text DEFAULT 'minpaku' NOT NULL,
	`license_number` text,
	`address` text NOT NULL,
	`address_en` text,
	`latitude` real,
	`longitude` real,
	`max_guests` integer NOT NULL,
	`bedrooms` integer DEFAULT 1 NOT NULL,
	`beds` integer DEFAULT 1 NOT NULL,
	`bathrooms` integer DEFAULT 1 NOT NULL,
	`check_in_time` text DEFAULT '15:00' NOT NULL,
	`check_out_time` text DEFAULT '11:00' NOT NULL,
	`base_cleaning_fee` integer DEFAULT 0 NOT NULL,
	`synced_cleaning_fee` integer,
	`direct_rate_multiplier` real DEFAULT 1 NOT NULL,
	`fallback_weekday_price` integer NOT NULL,
	`fallback_weekend_price` integer NOT NULL,
	`min_nights_default` integer DEFAULT 1 NOT NULL,
	`lodging_tax_per_person_night` integer DEFAULT 0 NOT NULL,
	`consumption_tax_mode` text DEFAULT 'inclusive' NOT NULL,
	`cancellation_policy` text NOT NULL,
	`amenities` text NOT NULL,
	`feature_tags_ja` text NOT NULL,
	`feature_tags_en` text NOT NULL,
	`house_rules_ja` text,
	`house_rules_en` text,
	`checkin_guide_ja` text,
	`checkin_guide_en` text,
	`access_ja` text,
	`access_en` text,
	`studio_info_ja` text,
	`studio_info_en` text,
	`showroom_info_ja` text,
	`showroom_info_en` text,
	`contact_email` text,
	`sync_provider` text DEFAULT 'airbnb_mirror' NOT NULL,
	`external_property_id` text,
	`airbnb_ical_url` text,
	`ical_export_token` text NOT NULL,
	`last_rates_sync_at` integer,
	`last_ical_sync_at` integer,
	`is_published` integer DEFAULT false NOT NULL,
	`is_sample` integer DEFAULT false NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `properties_slug_unique` ON `properties` (`slug`);--> statement-breakpoint
CREATE TABLE `property_media` (
	`id` text PRIMARY KEY NOT NULL,
	`property_id` text NOT NULL,
	`r2_key` text,
	`url` text NOT NULL,
	`media_type` text DEFAULT 'image' NOT NULL,
	`category` text DEFAULT 'exterior' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`is_hero` integer DEFAULT false NOT NULL,
	`alt_ja` text,
	`alt_en` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`property_id`) REFERENCES `properties`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `property_media_property_idx` ON `property_media` (`property_id`,`sort_order`);--> statement-breakpoint
CREATE TABLE `session` (
	`id` text PRIMARY KEY NOT NULL,
	`expires_at` integer NOT NULL,
	`token` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`user_id` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `session_token_unique` ON `session` (`token`);--> statement-breakpoint
CREATE INDEX `session_user_idx` ON `session` (`user_id`);--> statement-breakpoint
CREATE TABLE `sync_logs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`property_id` text,
	`provider` text NOT NULL,
	`sync_type` text NOT NULL,
	`status` text NOT NULL,
	`message` text,
	`duration_ms` integer,
	`executed_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `sync_logs_executed_idx` ON `sync_logs` (`executed_at`);--> statement-breakpoint
CREATE INDEX `sync_logs_property_idx` ON `sync_logs` (`property_id`);--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`email_verified` integer DEFAULT false NOT NULL,
	`image` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_email_unique` ON `user` (`email`);--> statement-breakpoint
CREATE TABLE `verification` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `verification_identifier_idx` ON `verification` (`identifier`);