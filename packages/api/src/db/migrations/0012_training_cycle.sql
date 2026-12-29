CREATE TABLE `training_cycle` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`name` text NOT NULL,
	`routine_ids` text NOT NULL,
	`program_id` integer,
	`active_since` integer,
	`hevy_derived` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`program_id`) REFERENCES `training_program`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_training_cycle_user` ON `training_cycle` (`user_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_training_cycle_active` ON `training_cycle` (`user_id`) WHERE active_since is not null;--> statement-breakpoint
CREATE INDEX `idx_training_cycle_program` ON `training_cycle` (`program_id`);