CREATE TABLE `workout_feedback` (
	`user_id` integer NOT NULL,
	`workout_id` text NOT NULL,
	`rating` integer,
	`note` text,
	`hevy_derived` integer DEFAULT true NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `workout_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
