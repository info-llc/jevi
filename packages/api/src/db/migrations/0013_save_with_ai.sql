ALTER TABLE `meal_estimate` ADD `goal` text DEFAULT 'log' NOT NULL;--> statement-breakpoint
ALTER TABLE `user_food` ADD `estimated` integer DEFAULT false NOT NULL;