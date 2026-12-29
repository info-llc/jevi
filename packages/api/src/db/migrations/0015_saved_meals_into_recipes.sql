PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_recipe_item` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`recipe_id` integer NOT NULL,
	`user_id` integer NOT NULL,
	`food_ref` text,
	`source` text NOT NULL,
	`name` text NOT NULL,
	`brand` text,
	`grams` real,
	`kcal` real NOT NULL,
	`protein` real NOT NULL,
	`carbs` real NOT NULL,
	`fat` real NOT NULL,
	`fiber` real,
	`sugars` real,
	`sat_fat` real,
	`salt` real,
	`alcohol` real,
	FOREIGN KEY (`recipe_id`) REFERENCES `recipe`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
INSERT INTO `__new_recipe_item`("id", "recipe_id", "user_id", "food_ref", "source", "name", "brand", "grams", "kcal", "protein", "carbs", "fat", "fiber", "sugars", "sat_fat", "salt", "alcohol") SELECT "id", "recipe_id", "user_id", "food_ref", "source", "name", "brand", "grams", "kcal", "protein", "carbs", "fat", "fiber", "sugars", "sat_fat", "salt", "alcohol" FROM `recipe_item`;--> statement-breakpoint
DROP TABLE `recipe_item`;--> statement-breakpoint
ALTER TABLE `__new_recipe_item` RENAME TO `recipe_item`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `idx_recipe_item_recipe` ON `recipe_item` (`recipe_id`);--> statement-breakpoint
CREATE INDEX `idx_recipe_item_user` ON `recipe_item` (`user_id`);--> statement-breakpoint
ALTER TABLE `meal_item` ADD `servings` real;--> statement-breakpoint
ALTER TABLE `recipe` ADD `last_used_at` integer;--> statement-breakpoint
-- cada comida guardada pasa a receta de una ración; aliasKey es js: la clave provisional la cambia name-keys.ts al abrir
INSERT INTO `recipe`("user_id", "name", "name_key", "servings", "cooked_weight_g", "last_used_at", "created_at", "updated_at") SELECT "user_id", "name", 'saved:' || "id", 1, NULL, "last_used_at", "created_at", "created_at" FROM `saved_meal` ORDER BY "id";--> statement-breakpoint
-- una receta no lleva otra: esa línea se queda con lo que sumaba, sin alimento detrás
INSERT INTO `recipe_item`("recipe_id", "user_id", "food_ref", "source", "name", "brand", "grams", "kcal", "protein", "carbs", "fat", "fiber", "sugars", "sat_fat", "salt", "alcohol") SELECT r."id", i."user_id", CASE i."source" WHEN 'recipe' THEN NULL ELSE i."food_ref" END, CASE i."source" WHEN 'recipe' THEN 'manual' ELSE i."source" END, i."name", i."brand", i."grams", i."kcal", i."protein", i."carbs", i."fat", i."fiber", i."sugars", i."sat_fat", i."salt", i."alcohol" FROM `saved_meal_item` i JOIN `recipe` r ON r."name_key" = 'saved:' || i."saved_meal_id" ORDER BY i."id";--> statement-breakpoint
UPDATE `meal_estimate` SET "goal" = 'recipe' WHERE "goal" = 'meal';--> statement-breakpoint
DROP TABLE `saved_meal_item`;--> statement-breakpoint
DROP TABLE `saved_meal`;
