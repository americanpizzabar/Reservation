CREATE TABLE `rate_limits` (
	`key` text PRIMARY KEY NOT NULL,
	`count` integer NOT NULL,
	`reset_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `bookings` ADD `refund_pending_since` integer;--> statement-breakpoint
ALTER TABLE `bookings` ADD `cancellation_policy` text;--> statement-breakpoint
ALTER TABLE `bookings` ADD `owner_notified_at` integer;--> statement-breakpoint
ALTER TABLE `bookings` ADD `not_completed_email_sent_at` integer;--> statement-breakpoint
ALTER TABLE `bookings` ADD `client_key` text;--> statement-breakpoint
ALTER TABLE `daily_inventory_rates` ADD `price_synced_at` integer;