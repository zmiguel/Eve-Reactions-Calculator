CREATE TABLE `planner_plans` (
	`user_id` text NOT NULL,
	`plan_id` text NOT NULL,
	`name` text NOT NULL,
	`code` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `plan_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`user_id`) ON UPDATE no action ON DELETE cascade
);
