CREATE TABLE `channel_connections` (
	`id` text PRIMARY KEY NOT NULL,
	`refresh_token_enc` text,
	`access_token_enc` text,
	`access_token_expires_at` integer,
	`account` text,
	`connected_at` integer,
	`last_error` text,
	`last_webhook_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `bookings` ADD `channel_push_attempted_at` integer;--> statement-breakpoint
ALTER TABLE `bookings` ADD `channel_issue` text;--> statement-breakpoint
ALTER TABLE `bookings` ADD `finalize_lease_until` integer;--> statement-breakpoint
ALTER TABLE `daily_inventory_rates` ADD `max_nights` integer;--> statement-breakpoint
ALTER TABLE `daily_inventory_rates` ADD `no_check_in` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `daily_inventory_rates` ADD `no_check_out` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `daily_inventory_rates` ADD `channel_blackout` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `properties` ADD `beds24_settings` text;--> statement-breakpoint
ALTER TABLE `properties` ADD `beds24_status` text;--> statement-breakpoint
ALTER TABLE `properties` ADD `channel_sync_requested_at` integer;