CREATE TABLE `training_program` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`prefs` text NOT NULL,
	`status` text DEFAULT 'evaluating' NOT NULL,
	`run_id` integer,
	`requeued` integer DEFAULT false NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`sent` text,
	`program` text,
	`created` text,
	`ai_model` text,
	`ai_provider` text,
	`reported_at` integer,
	`discarded_at` integer,
	`applied_at` integer,
	`hevy_derived` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_training_program_user` ON `training_program` (`user_id`,`created_at`);