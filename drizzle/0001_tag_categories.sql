CREATE TABLE `project_tag_categories` (
	`project_id` text NOT NULL,
	`category_id` text NOT NULL,
	PRIMARY KEY(`project_id`, `category_id`),
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`category_id`) REFERENCES `tag_categories`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `tag_categories` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`archived_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tag_categories_name_unique` ON `tag_categories` (`name`);--> statement-breakpoint
ALTER TABLE `tags` ADD `category_id` text REFERENCES tag_categories(id);--> statement-breakpoint
CREATE INDEX `tags_category_idx` ON `tags` (`category_id`);--> statement-breakpoint
-- Datenübernahme: bestehende Tags kommen in die Kategorie „Allgemein“.
INSERT INTO `tag_categories` (`id`, `name`, `created_at`)
  SELECT 'tc-allgemein', 'Allgemein', unixepoch() * 1000
  WHERE EXISTS (SELECT 1 FROM `tags`);--> statement-breakpoint
UPDATE `tags` SET `category_id` = 'tc-allgemein'
  WHERE `category_id` IS NULL AND EXISTS (SELECT 1 FROM `tag_categories` WHERE `id` = 'tc-allgemein');--> statement-breakpoint
-- Projekte, die bisher Tags erlaubten, bekommen diese Kategorie.
INSERT INTO `project_tag_categories` (`project_id`, `category_id`)
  SELECT `id`, 'tc-allgemein' FROM `projects`
  WHERE `tag_mode` IN ('all', 'selected') AND EXISTS (SELECT 1 FROM `tag_categories` WHERE `id` = 'tc-allgemein');
