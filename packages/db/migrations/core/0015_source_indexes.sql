CREATE INDEX `inventory_sources_character_id_idx` ON `inventory_sources` (`character_id`);--> statement-breakpoint
CREATE INDEX `tracked_contracts_source_id_idx` ON `tracked_contracts` (`source_id`);--> statement-breakpoint
CREATE INDEX `tracked_jobs_source_id_idx` ON `tracked_jobs` (`source_id`);--> statement-breakpoint
CREATE INDEX `tracked_journal_source_id_idx` ON `tracked_journal` (`source_id`);--> statement-breakpoint
CREATE INDEX `tracked_orders_source_id_idx` ON `tracked_orders` (`source_id`);--> statement-breakpoint
CREATE INDEX `tracked_transactions_source_id_idx` ON `tracked_transactions` (`source_id`);