CREATE TABLE `catalog` (
	`source_id` text NOT NULL,
	`manga_id` text NOT NULL,
	`title` text NOT NULL,
	`cover` text,
	`year` integer,
	`status` text,
	`type` text,
	`authors` text DEFAULT '' NOT NULL,
	`tags` text DEFAULT '' NOT NULL,
	`official` integer DEFAULT 0 NOT NULL,
	`popularity_rank` integer,
	`followers_rank` integer,
	`crawled_at` integer NOT NULL,
	PRIMARY KEY(`source_id`, `manga_id`)
);
--> statement-breakpoint
CREATE INDEX `catalog_pop_idx` ON `catalog` (`source_id`,`popularity_rank`);--> statement-breakpoint
CREATE INDEX `catalog_followers_idx` ON `catalog` (`source_id`,`followers_rank`);--> statement-breakpoint
CREATE INDEX `catalog_title_idx` ON `catalog` (`source_id`,`title`);