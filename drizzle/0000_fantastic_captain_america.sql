CREATE TABLE `puls_account` (
	`singleton` integer PRIMARY KEY NOT NULL,
	`subject` text NOT NULL,
	`generation` text NOT NULL,
	`revision` integer NOT NULL,
	`updated` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `puls_activities` (
	`record_id` text PRIMARY KEY NOT NULL,
	`revision` integer NOT NULL,
	`content` text
);
--> statement-breakpoint
CREATE INDEX `puls_activities_changes` ON `puls_activities` (`revision`,`record_id`);--> statement-breakpoint
CREATE TABLE `puls_days` (
	`record_id` text PRIMARY KEY NOT NULL,
	`revision` integer NOT NULL,
	`content` text
);
--> statement-breakpoint
CREATE INDEX `puls_days_changes` ON `puls_days` (`revision`,`record_id`);--> statement-breakpoint
CREATE TABLE `puls_preferences` (
	`record_id` text PRIMARY KEY NOT NULL,
	`revision` integer NOT NULL,
	`content` text
);
--> statement-breakpoint
CREATE INDEX `puls_preferences_changes` ON `puls_preferences` (`revision`,`record_id`);