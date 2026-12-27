CREATE TABLE `puls_tracks` (
	`record_id` text PRIMARY KEY NOT NULL,
	`link` text NOT NULL,
	`fields` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `puls_tracks_link_unique` ON `puls_tracks` (`link`);