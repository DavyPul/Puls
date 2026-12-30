CREATE TABLE `puls_garmin_history` (
	`slot` integer PRIMARY KEY NOT NULL,
	`content` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `puls_garmin_job` (
	`singleton` integer PRIMARY KEY NOT NULL,
	`generation` text,
	`credential` text,
	`lease` text,
	`lease_until` integer,
	`next_try` integer,
	`heartbeat` integer,
	`attempted` integer,
	`succeeded` integer,
	`result` text
);
