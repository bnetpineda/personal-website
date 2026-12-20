CREATE TABLE `account_connections` (
	`provider` text PRIMARY KEY NOT NULL,
	`encrypted_credentials` text NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`include_in_net_worth` integer DEFAULT false NOT NULL,
	`snapshot` text,
	`last_attempt_at` integer,
	`last_synced_at` integer,
	`error` text,
	`credentials_expire_on` text,
	`history_synced_at` integer,
	`history_error` text,
	`history_coverage` text,
	`sync_lease` text,
	`lease_expires_at` integer,
	`created_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	CONSTRAINT "account_connections_provider" CHECK("account_connections"."provider" in ('binance', 'ibkr', 'hyperliquid')),
	CONSTRAINT "account_connections_enabled_boolean" CHECK("account_connections"."enabled" in (0, 1)),
	CONSTRAINT "account_connections_include_in_net_worth_boolean" CHECK("account_connections"."include_in_net_worth" in (0, 1)),
	CONSTRAINT "account_connections_snapshot_json" CHECK("account_connections"."snapshot" is null or (typeof("account_connections"."snapshot") = 'text' and json_valid("account_connections"."snapshot"))),
	CONSTRAINT "account_connections_last_attempt_at_timestamp" CHECK("account_connections"."last_attempt_at" is null or typeof("account_connections"."last_attempt_at") = 'integer'),
	CONSTRAINT "account_connections_last_synced_at_timestamp" CHECK("account_connections"."last_synced_at" is null or typeof("account_connections"."last_synced_at") = 'integer'),
	CONSTRAINT "account_connections_credentials_expire_on_iso_date" CHECK("account_connections"."credentials_expire_on" is null or (typeof("account_connections"."credentials_expire_on") = 'text' and length("account_connections"."credentials_expire_on") = 10
      and substr("account_connections"."credentials_expire_on", 5, 1) = '-' and substr("account_connections"."credentials_expire_on", 8, 1) = '-'
      and length("account_connections"."credentials_expire_on") - length(replace("account_connections"."credentials_expire_on", '-', '')) = 2
      and "account_connections"."credentials_expire_on" not glob '*[^0-9-]*' and date("account_connections"."credentials_expire_on", '+0 days') is "account_connections"."credentials_expire_on")),
	CONSTRAINT "account_connections_history_synced_at_timestamp" CHECK("account_connections"."history_synced_at" is null or typeof("account_connections"."history_synced_at") = 'integer'),
	CONSTRAINT "account_connections_history_coverage_json" CHECK("account_connections"."history_coverage" is null or (typeof("account_connections"."history_coverage") = 'text' and json_valid("account_connections"."history_coverage"))),
	CONSTRAINT "account_connections_sync_lease_uuid" CHECK("account_connections"."sync_lease" is null or (typeof("account_connections"."sync_lease") = 'text' and length("account_connections"."sync_lease") = 36
      and substr("account_connections"."sync_lease", 9, 1) = '-' and substr("account_connections"."sync_lease", 14, 1) = '-' and substr("account_connections"."sync_lease", 19, 1) = '-' and substr("account_connections"."sync_lease", 24, 1) = '-'
      and length("account_connections"."sync_lease") - length(replace("account_connections"."sync_lease", '-', '')) = 4
      and "account_connections"."sync_lease" not glob '*[^0-9a-fA-F-]*')),
	CONSTRAINT "account_connections_lease_expires_at_timestamp" CHECK("account_connections"."lease_expires_at" is null or typeof("account_connections"."lease_expires_at") = 'integer'),
	CONSTRAINT "account_connections_created_at_timestamp" CHECK("account_connections"."created_at" is null or typeof("account_connections"."created_at") = 'integer'),
	CONSTRAINT "account_connections_updated_at_timestamp" CHECK("account_connections"."updated_at" is null or typeof("account_connections"."updated_at") = 'integer')
);
--> statement-breakpoint
CREATE TABLE `admin_state` (
	`id` integer PRIMARY KEY DEFAULT 1 NOT NULL,
	`session_epoch` integer DEFAULT 0 NOT NULL,
	`updated_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	CONSTRAINT "admin_state_single_row" CHECK("admin_state"."id" = 1),
	CONSTRAINT "admin_state_id_integer" CHECK("admin_state"."id" is null or typeof("admin_state"."id") = 'integer'),
	CONSTRAINT "admin_state_session_epoch_integer" CHECK("admin_state"."session_epoch" is null or typeof("admin_state"."session_epoch") = 'integer'),
	CONSTRAINT "admin_state_updated_at_timestamp" CHECK("admin_state"."updated_at" is null or typeof("admin_state"."updated_at") = 'integer')
);
--> statement-breakpoint
CREATE TABLE `ai_summaries` (
	`id` text PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random()) % 4 + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))) NOT NULL,
	`model` text NOT NULL,
	`input_hash` text NOT NULL,
	`summary` text NOT NULL,
	`created_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	CONSTRAINT "ai_summaries_id_uuid" CHECK("ai_summaries"."id" is null or (typeof("ai_summaries"."id") = 'text' and length("ai_summaries"."id") = 36
      and substr("ai_summaries"."id", 9, 1) = '-' and substr("ai_summaries"."id", 14, 1) = '-' and substr("ai_summaries"."id", 19, 1) = '-' and substr("ai_summaries"."id", 24, 1) = '-'
      and length("ai_summaries"."id") - length(replace("ai_summaries"."id", '-', '')) = 4
      and "ai_summaries"."id" not glob '*[^0-9a-fA-F-]*')),
	CONSTRAINT "ai_summaries_summary_json" CHECK("ai_summaries"."summary" is null or (typeof("ai_summaries"."summary") = 'text' and json_valid("ai_summaries"."summary"))),
	CONSTRAINT "ai_summaries_created_at_timestamp" CHECK("ai_summaries"."created_at" is null or typeof("ai_summaries"."created_at") = 'integer')
);
--> statement-breakpoint
CREATE INDEX `ai_summaries_created_at_idx` ON `ai_summaries` (`created_at`);--> statement-breakpoint
CREATE TABLE `auto_taught_payees` (
	`id` text PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random()) % 4 + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))) NOT NULL,
	`payee` text NOT NULL,
	`payee_key` text NOT NULL,
	`kind` text NOT NULL,
	`category_id` integer NOT NULL,
	`rule_id` text,
	`rule_before` text,
	`entries_before` text NOT NULL,
	`created_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	`undone_at` integer,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`rule_id`) REFERENCES `category_rules`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "auto_taught_payees_id_uuid" CHECK("auto_taught_payees"."id" is null or (typeof("auto_taught_payees"."id") = 'text' and length("auto_taught_payees"."id") = 36
      and substr("auto_taught_payees"."id", 9, 1) = '-' and substr("auto_taught_payees"."id", 14, 1) = '-' and substr("auto_taught_payees"."id", 19, 1) = '-' and substr("auto_taught_payees"."id", 24, 1) = '-'
      and length("auto_taught_payees"."id") - length(replace("auto_taught_payees"."id", '-', '')) = 4
      and "auto_taught_payees"."id" not glob '*[^0-9a-fA-F-]*')),
	CONSTRAINT "auto_taught_payees_rule_id_uuid" CHECK("auto_taught_payees"."rule_id" is null or (typeof("auto_taught_payees"."rule_id") = 'text' and length("auto_taught_payees"."rule_id") = 36
      and substr("auto_taught_payees"."rule_id", 9, 1) = '-' and substr("auto_taught_payees"."rule_id", 14, 1) = '-' and substr("auto_taught_payees"."rule_id", 19, 1) = '-' and substr("auto_taught_payees"."rule_id", 24, 1) = '-'
      and length("auto_taught_payees"."rule_id") - length(replace("auto_taught_payees"."rule_id", '-', '')) = 4
      and "auto_taught_payees"."rule_id" not glob '*[^0-9a-fA-F-]*')),
	CONSTRAINT "auto_taught_payees_kind_enum" CHECK("auto_taught_payees"."kind" in ('income', 'expense')),
	CONSTRAINT "auto_taught_payees_category_id_integer" CHECK("auto_taught_payees"."category_id" is null or typeof("auto_taught_payees"."category_id") = 'integer'),
	CONSTRAINT "auto_taught_payees_rule_before_json" CHECK("auto_taught_payees"."rule_before" is null or (typeof("auto_taught_payees"."rule_before") = 'text' and json_valid("auto_taught_payees"."rule_before"))),
	CONSTRAINT "auto_taught_payees_entries_before_json" CHECK("auto_taught_payees"."entries_before" is null or (typeof("auto_taught_payees"."entries_before") = 'text' and json_valid("auto_taught_payees"."entries_before"))),
	CONSTRAINT "auto_taught_payees_created_at_timestamp" CHECK("auto_taught_payees"."created_at" is null or typeof("auto_taught_payees"."created_at") = 'integer'),
	CONSTRAINT "auto_taught_payees_undone_at_timestamp" CHECK("auto_taught_payees"."undone_at" is null or typeof("auto_taught_payees"."undone_at") = 'integer')
);
--> statement-breakpoint
CREATE INDEX `auto_taught_payees_key_idx` ON `auto_taught_payees` (`payee_key`,`kind`);--> statement-breakpoint
CREATE TABLE `cash_flows` (
	`id` text PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random()) % 4 + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))) NOT NULL,
	`kind` text NOT NULL,
	`occurred_on` text NOT NULL,
	`amount` text NOT NULL,
	`currency` text(3) DEFAULT 'PHP' NOT NULL,
	`amount_php` text NOT NULL,
	`category_id` integer NOT NULL,
	`description` text NOT NULL,
	`account` text,
	`notes` text,
	`recurring_id` text,
	`recurring_on` text,
	`liability_id` text,
	`created_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`recurring_id`) REFERENCES `recurring_cash_flows`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`liability_id`) REFERENCES `liabilities`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "cash_flows_id_uuid" CHECK("cash_flows"."id" is null or (typeof("cash_flows"."id") = 'text' and length("cash_flows"."id") = 36
      and substr("cash_flows"."id", 9, 1) = '-' and substr("cash_flows"."id", 14, 1) = '-' and substr("cash_flows"."id", 19, 1) = '-' and substr("cash_flows"."id", 24, 1) = '-'
      and length("cash_flows"."id") - length(replace("cash_flows"."id", '-', '')) = 4
      and "cash_flows"."id" not glob '*[^0-9a-fA-F-]*')),
	CONSTRAINT "cash_flows_recurring_id_uuid" CHECK("cash_flows"."recurring_id" is null or (typeof("cash_flows"."recurring_id") = 'text' and length("cash_flows"."recurring_id") = 36
      and substr("cash_flows"."recurring_id", 9, 1) = '-' and substr("cash_flows"."recurring_id", 14, 1) = '-' and substr("cash_flows"."recurring_id", 19, 1) = '-' and substr("cash_flows"."recurring_id", 24, 1) = '-'
      and length("cash_flows"."recurring_id") - length(replace("cash_flows"."recurring_id", '-', '')) = 4
      and "cash_flows"."recurring_id" not glob '*[^0-9a-fA-F-]*')),
	CONSTRAINT "cash_flows_liability_id_uuid" CHECK("cash_flows"."liability_id" is null or (typeof("cash_flows"."liability_id") = 'text' and length("cash_flows"."liability_id") = 36
      and substr("cash_flows"."liability_id", 9, 1) = '-' and substr("cash_flows"."liability_id", 14, 1) = '-' and substr("cash_flows"."liability_id", 19, 1) = '-' and substr("cash_flows"."liability_id", 24, 1) = '-'
      and length("cash_flows"."liability_id") - length(replace("cash_flows"."liability_id", '-', '')) = 4
      and "cash_flows"."liability_id" not glob '*[^0-9a-fA-F-]*')),
	CONSTRAINT "cash_flows_kind_enum" CHECK("cash_flows"."kind" in ('income', 'expense')),
	CONSTRAINT "cash_flows_occurred_on_iso_date" CHECK("cash_flows"."occurred_on" is null or (typeof("cash_flows"."occurred_on") = 'text' and length("cash_flows"."occurred_on") = 10
      and substr("cash_flows"."occurred_on", 5, 1) = '-' and substr("cash_flows"."occurred_on", 8, 1) = '-'
      and length("cash_flows"."occurred_on") - length(replace("cash_flows"."occurred_on", '-', '')) = 2
      and "cash_flows"."occurred_on" not glob '*[^0-9-]*' and date("cash_flows"."occurred_on", '+0 days') is "cash_flows"."occurred_on")),
	CONSTRAINT "cash_flows_recurring_on_iso_date" CHECK("cash_flows"."recurring_on" is null or (typeof("cash_flows"."recurring_on") = 'text' and length("cash_flows"."recurring_on") = 10
      and substr("cash_flows"."recurring_on", 5, 1) = '-' and substr("cash_flows"."recurring_on", 8, 1) = '-'
      and length("cash_flows"."recurring_on") - length(replace("cash_flows"."recurring_on", '-', '')) = 2
      and "cash_flows"."recurring_on" not glob '*[^0-9-]*' and date("cash_flows"."recurring_on", '+0 days') is "cash_flows"."recurring_on")),
	CONSTRAINT "cash_flows_amount_decimal" CHECK("cash_flows"."amount" is null or (typeof("cash_flows"."amount") = 'text' and length("cash_flows"."amount") > 0 and "cash_flows"."amount" <> '-' and "cash_flows"."amount" not glob '*[^0-9.-]*'
    and "cash_flows"."amount" not glob '*.*.*' and substr("cash_flows"."amount", 2) not glob '*[^0-9.]*' and "cash_flows"."amount" not glob '.*'
    and "cash_flows"."amount" not glob '-.*' and "cash_flows"."amount" not glob '*.' and "cash_flows"."amount" not glob '0[0-9]*' and "cash_flows"."amount" not glob '-0[0-9]*' and instr("cash_flows"."amount", '.') > 0 and length("cash_flows"."amount") - instr("cash_flows"."amount", '.') = 2 and instr("cash_flows"."amount", '.') - 1 - (substr("cash_flows"."amount", 1, 1) = '-') <= 12)),
	CONSTRAINT "cash_flows_amount_php_decimal" CHECK("cash_flows"."amount_php" is null or (typeof("cash_flows"."amount_php") = 'text' and length("cash_flows"."amount_php") > 0 and "cash_flows"."amount_php" <> '-' and "cash_flows"."amount_php" not glob '*[^0-9.-]*'
    and "cash_flows"."amount_php" not glob '*.*.*' and substr("cash_flows"."amount_php", 2) not glob '*[^0-9.]*' and "cash_flows"."amount_php" not glob '.*'
    and "cash_flows"."amount_php" not glob '-.*' and "cash_flows"."amount_php" not glob '*.' and "cash_flows"."amount_php" not glob '0[0-9]*' and "cash_flows"."amount_php" not glob '-0[0-9]*' and instr("cash_flows"."amount_php", '.') > 0 and length("cash_flows"."amount_php") - instr("cash_flows"."amount_php", '.') = 2 and instr("cash_flows"."amount_php", '.') - 1 - (substr("cash_flows"."amount_php", 1, 1) = '-') <= 12)),
	CONSTRAINT "cash_flows_category_id_integer" CHECK("cash_flows"."category_id" is null or typeof("cash_flows"."category_id") = 'integer'),
	CONSTRAINT "cash_flows_currency_format" CHECK(length("cash_flows"."currency") = 3 and "cash_flows"."currency" not glob '*[^A-Z]*'),
	CONSTRAINT "cash_flows_created_at_timestamp" CHECK("cash_flows"."created_at" is null or typeof("cash_flows"."created_at") = 'integer'),
	CONSTRAINT "cash_flows_updated_at_timestamp" CHECK("cash_flows"."updated_at" is null or typeof("cash_flows"."updated_at") = 'integer'),
	CONSTRAINT "cash_flows_amount_positive" CHECK(cast("cash_flows"."amount" as numeric) > 0)
);
--> statement-breakpoint
CREATE INDEX `cash_flows_kind_occurred_on_idx` ON `cash_flows` (`kind`,`occurred_on`);--> statement-breakpoint
CREATE INDEX `cash_flows_category_id_idx` ON `cash_flows` (`category_id`);--> statement-breakpoint
CREATE INDEX `cash_flows_liability_id_idx` ON `cash_flows` (`liability_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `cash_flows_recurring_occurrence_unique` ON `cash_flows` (`recurring_id`,`recurring_on`);--> statement-breakpoint
CREATE TABLE `categories` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`color` text(7) NOT NULL,
	`monthly_budget` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	CONSTRAINT "categories_kind_enum" CHECK("categories"."kind" in ('income', 'expense')),
	CONSTRAINT "categories_id_integer" CHECK("categories"."id" is null or typeof("categories"."id") = 'integer'),
	CONSTRAINT "categories_color_hex" CHECK(length("categories"."color") = 7 and substr("categories"."color", 1, 1) = '#' and length("categories"."color") - length(replace("categories"."color", '#', '')) = 1 and "categories"."color" not glob '*[^0-9a-fA-F#]*'),
	CONSTRAINT "categories_monthly_budget_decimal" CHECK("categories"."monthly_budget" is null or (typeof("categories"."monthly_budget") = 'text' and length("categories"."monthly_budget") > 0 and "categories"."monthly_budget" <> '-' and "categories"."monthly_budget" not glob '*[^0-9.-]*'
    and "categories"."monthly_budget" not glob '*.*.*' and substr("categories"."monthly_budget", 2) not glob '*[^0-9.]*' and "categories"."monthly_budget" not glob '.*'
    and "categories"."monthly_budget" not glob '-.*' and "categories"."monthly_budget" not glob '*.' and "categories"."monthly_budget" not glob '0[0-9]*' and "categories"."monthly_budget" not glob '-0[0-9]*' and instr("categories"."monthly_budget", '.') > 0 and length("categories"."monthly_budget") - instr("categories"."monthly_budget", '.') = 2 and instr("categories"."monthly_budget", '.') - 1 - (substr("categories"."monthly_budget", 1, 1) = '-') <= 12)),
	CONSTRAINT "categories_budget_nonnegative" CHECK("categories"."monthly_budget" is null or cast("categories"."monthly_budget" as numeric) >= 0),
	CONSTRAINT "categories_sort_order_integer" CHECK("categories"."sort_order" is null or typeof("categories"."sort_order") = 'integer'),
	CONSTRAINT "categories_archived_boolean" CHECK("categories"."archived" in (0, 1)),
	CONSTRAINT "categories_created_at_timestamp" CHECK("categories"."created_at" is null or typeof("categories"."created_at") = 'integer'),
	CONSTRAINT "categories_updated_at_timestamp" CHECK("categories"."updated_at" is null or typeof("categories"."updated_at") = 'integer')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `categories_kind_name_unique` ON `categories` (`kind`,`name`);--> statement-breakpoint
CREATE TABLE `category_budgets` (
	`category_id` integer NOT NULL,
	`month` text(7) NOT NULL,
	`amount` text,
	`created_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	PRIMARY KEY(`category_id`, `month`),
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "category_budgets_category_id_integer" CHECK("category_budgets"."category_id" is null or typeof("category_budgets"."category_id") = 'integer'),
	CONSTRAINT "category_budgets_amount_decimal" CHECK("category_budgets"."amount" is null or (typeof("category_budgets"."amount") = 'text' and length("category_budgets"."amount") > 0 and "category_budgets"."amount" <> '-' and "category_budgets"."amount" not glob '*[^0-9.-]*'
    and "category_budgets"."amount" not glob '*.*.*' and substr("category_budgets"."amount", 2) not glob '*[^0-9.]*' and "category_budgets"."amount" not glob '.*'
    and "category_budgets"."amount" not glob '-.*' and "category_budgets"."amount" not glob '*.' and "category_budgets"."amount" not glob '0[0-9]*' and "category_budgets"."amount" not glob '-0[0-9]*' and instr("category_budgets"."amount", '.') > 0 and length("category_budgets"."amount") - instr("category_budgets"."amount", '.') = 2 and instr("category_budgets"."amount", '.') - 1 - (substr("category_budgets"."amount", 1, 1) = '-') <= 12)),
	CONSTRAINT "category_budgets_created_at_timestamp" CHECK("category_budgets"."created_at" is null or typeof("category_budgets"."created_at") = 'integer'),
	CONSTRAINT "category_budgets_updated_at_timestamp" CHECK("category_budgets"."updated_at" is null or typeof("category_budgets"."updated_at") = 'integer'),
	CONSTRAINT "category_budgets_month_format" CHECK(length("category_budgets"."month") = 7 and substr("category_budgets"."month", 5, 1) = '-' and length("category_budgets"."month") - length(replace("category_budgets"."month", '-', '')) = 1 and "category_budgets"."month" not glob '*[^0-9-]*' and cast(substr("category_budgets"."month", 6, 2) as integer) between 1 and 12),
	CONSTRAINT "category_budgets_amount_nonnegative" CHECK("category_budgets"."amount" is null or cast("category_budgets"."amount" as numeric) >= 0)
);
--> statement-breakpoint
CREATE TABLE `category_rules` (
	`id` text PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random()) % 4 + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))) NOT NULL,
	`contains` text NOT NULL,
	`provider` text,
	`kind` text NOT NULL,
	`category_id` integer NOT NULL,
	`auto_post` integer DEFAULT false NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`created_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "category_rules_id_uuid" CHECK("category_rules"."id" is null or (typeof("category_rules"."id") = 'text' and length("category_rules"."id") = 36
      and substr("category_rules"."id", 9, 1) = '-' and substr("category_rules"."id", 14, 1) = '-' and substr("category_rules"."id", 19, 1) = '-' and substr("category_rules"."id", 24, 1) = '-'
      and length("category_rules"."id") - length(replace("category_rules"."id", '-', '')) = 4
      and "category_rules"."id" not glob '*[^0-9a-fA-F-]*')),
	CONSTRAINT "category_rules_kind_enum" CHECK("category_rules"."kind" in ('income', 'expense')),
	CONSTRAINT "category_rules_category_id_integer" CHECK("category_rules"."category_id" is null or typeof("category_rules"."category_id") = 'integer'),
	CONSTRAINT "category_rules_auto_post_boolean" CHECK("category_rules"."auto_post" in (0, 1)),
	CONSTRAINT "category_rules_enabled_boolean" CHECK("category_rules"."enabled" in (0, 1)),
	CONSTRAINT "category_rules_created_at_timestamp" CHECK("category_rules"."created_at" is null or typeof("category_rules"."created_at") = 'integer'),
	CONSTRAINT "category_rules_updated_at_timestamp" CHECK("category_rules"."updated_at" is null or typeof("category_rules"."updated_at") = 'integer')
);
--> statement-breakpoint
CREATE TABLE `daily_job_runs` (
	`id` text PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random()) % 4 + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))) NOT NULL,
	`started_at` integer NOT NULL,
	`finished_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	`steps` text NOT NULL,
	CONSTRAINT "daily_job_runs_id_uuid" CHECK("daily_job_runs"."id" is null or (typeof("daily_job_runs"."id") = 'text' and length("daily_job_runs"."id") = 36
      and substr("daily_job_runs"."id", 9, 1) = '-' and substr("daily_job_runs"."id", 14, 1) = '-' and substr("daily_job_runs"."id", 19, 1) = '-' and substr("daily_job_runs"."id", 24, 1) = '-'
      and length("daily_job_runs"."id") - length(replace("daily_job_runs"."id", '-', '')) = 4
      and "daily_job_runs"."id" not glob '*[^0-9a-fA-F-]*')),
	CONSTRAINT "daily_job_runs_steps_json" CHECK("daily_job_runs"."steps" is null or (typeof("daily_job_runs"."steps") = 'text' and json_valid("daily_job_runs"."steps"))),
	CONSTRAINT "daily_job_runs_started_at_timestamp" CHECK("daily_job_runs"."started_at" is null or typeof("daily_job_runs"."started_at") = 'integer'),
	CONSTRAINT "daily_job_runs_finished_at_timestamp" CHECK("daily_job_runs"."finished_at" is null or typeof("daily_job_runs"."finished_at") = 'integer')
);
--> statement-breakpoint
CREATE INDEX `daily_job_runs_started_at_idx` ON `daily_job_runs` (`started_at`);--> statement-breakpoint
CREATE TABLE `fx_rate_history` (
	`currency` text(3) NOT NULL,
	`on` text NOT NULL,
	`rate_to_php` text NOT NULL,
	PRIMARY KEY(`currency`, `on`),
	CONSTRAINT "fx_rate_history_currency_length" CHECK("fx_rate_history"."currency" is null or length("fx_rate_history"."currency") <= 3),
	CONSTRAINT "fx_rate_history_on_iso_date" CHECK("fx_rate_history"."on" is null or (typeof("fx_rate_history"."on") = 'text' and length("fx_rate_history"."on") = 10
      and substr("fx_rate_history"."on", 5, 1) = '-' and substr("fx_rate_history"."on", 8, 1) = '-'
      and length("fx_rate_history"."on") - length(replace("fx_rate_history"."on", '-', '')) = 2
      and "fx_rate_history"."on" not glob '*[^0-9-]*' and date("fx_rate_history"."on", '+0 days') is "fx_rate_history"."on")),
	CONSTRAINT "fx_rate_history_rate_to_php_decimal" CHECK("fx_rate_history"."rate_to_php" is null or (typeof("fx_rate_history"."rate_to_php") = 'text' and length("fx_rate_history"."rate_to_php") > 0 and "fx_rate_history"."rate_to_php" <> '-' and "fx_rate_history"."rate_to_php" not glob '*[^0-9.-]*'
    and "fx_rate_history"."rate_to_php" not glob '*.*.*' and substr("fx_rate_history"."rate_to_php", 2) not glob '*[^0-9.]*' and "fx_rate_history"."rate_to_php" not glob '.*'
    and "fx_rate_history"."rate_to_php" not glob '-.*' and "fx_rate_history"."rate_to_php" not glob '*.' and "fx_rate_history"."rate_to_php" not glob '0[0-9]*' and "fx_rate_history"."rate_to_php" not glob '-0[0-9]*')),
	CONSTRAINT "fx_rate_history_rate_positive" CHECK(cast("fx_rate_history"."rate_to_php" as numeric) > 0)
);
--> statement-breakpoint
CREATE TABLE `fx_rates` (
	`currency` text(3) PRIMARY KEY NOT NULL,
	`rate_to_php` text NOT NULL,
	`as_of` text NOT NULL,
	`updated_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	CONSTRAINT "fx_rates_currency_length" CHECK("fx_rates"."currency" is null or length("fx_rates"."currency") <= 3),
	CONSTRAINT "fx_rates_rate_to_php_decimal" CHECK("fx_rates"."rate_to_php" is null or (typeof("fx_rates"."rate_to_php") = 'text' and length("fx_rates"."rate_to_php") > 0 and "fx_rates"."rate_to_php" <> '-' and "fx_rates"."rate_to_php" not glob '*[^0-9.-]*'
    and "fx_rates"."rate_to_php" not glob '*.*.*' and substr("fx_rates"."rate_to_php", 2) not glob '*[^0-9.]*' and "fx_rates"."rate_to_php" not glob '.*'
    and "fx_rates"."rate_to_php" not glob '-.*' and "fx_rates"."rate_to_php" not glob '*.' and "fx_rates"."rate_to_php" not glob '0[0-9]*' and "fx_rates"."rate_to_php" not glob '-0[0-9]*')),
	CONSTRAINT "fx_rates_as_of_iso_date" CHECK("fx_rates"."as_of" is null or (typeof("fx_rates"."as_of") = 'text' and length("fx_rates"."as_of") = 10
      and substr("fx_rates"."as_of", 5, 1) = '-' and substr("fx_rates"."as_of", 8, 1) = '-'
      and length("fx_rates"."as_of") - length(replace("fx_rates"."as_of", '-', '')) = 2
      and "fx_rates"."as_of" not glob '*[^0-9-]*' and date("fx_rates"."as_of", '+0 days') is "fx_rates"."as_of")),
	CONSTRAINT "fx_rates_updated_at_timestamp" CHECK("fx_rates"."updated_at" is null or typeof("fx_rates"."updated_at") = 'integer')
);
--> statement-breakpoint
CREATE TABLE `goals` (
	`id` text PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random()) % 4 + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))) NOT NULL,
	`name` text NOT NULL,
	`measure` text NOT NULL,
	`target` text NOT NULL,
	`saved` text,
	`target_on` text,
	`archived` integer DEFAULT false NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	CONSTRAINT "goals_id_uuid" CHECK("goals"."id" is null or (typeof("goals"."id") = 'text' and length("goals"."id") = 36
      and substr("goals"."id", 9, 1) = '-' and substr("goals"."id", 14, 1) = '-' and substr("goals"."id", 19, 1) = '-' and substr("goals"."id", 24, 1) = '-'
      and length("goals"."id") - length(replace("goals"."id", '-', '')) = 4
      and "goals"."id" not glob '*[^0-9a-fA-F-]*')),
	CONSTRAINT "goals_target_decimal" CHECK("goals"."target" is null or (typeof("goals"."target") = 'text' and length("goals"."target") > 0 and "goals"."target" <> '-' and "goals"."target" not glob '*[^0-9.-]*'
    and "goals"."target" not glob '*.*.*' and substr("goals"."target", 2) not glob '*[^0-9.]*' and "goals"."target" not glob '.*'
    and "goals"."target" not glob '-.*' and "goals"."target" not glob '*.' and "goals"."target" not glob '0[0-9]*' and "goals"."target" not glob '-0[0-9]*' and instr("goals"."target", '.') > 0 and length("goals"."target") - instr("goals"."target", '.') = 2 and instr("goals"."target", '.') - 1 - (substr("goals"."target", 1, 1) = '-') <= 12)),
	CONSTRAINT "goals_saved_decimal" CHECK("goals"."saved" is null or (typeof("goals"."saved") = 'text' and length("goals"."saved") > 0 and "goals"."saved" <> '-' and "goals"."saved" not glob '*[^0-9.-]*'
    and "goals"."saved" not glob '*.*.*' and substr("goals"."saved", 2) not glob '*[^0-9.]*' and "goals"."saved" not glob '.*'
    and "goals"."saved" not glob '-.*' and "goals"."saved" not glob '*.' and "goals"."saved" not glob '0[0-9]*' and "goals"."saved" not glob '-0[0-9]*' and instr("goals"."saved", '.') > 0 and length("goals"."saved") - instr("goals"."saved", '.') = 2 and instr("goals"."saved", '.') - 1 - (substr("goals"."saved", 1, 1) = '-') <= 12)),
	CONSTRAINT "goals_target_on_iso_date" CHECK("goals"."target_on" is null or (typeof("goals"."target_on") = 'text' and length("goals"."target_on") = 10
      and substr("goals"."target_on", 5, 1) = '-' and substr("goals"."target_on", 8, 1) = '-'
      and length("goals"."target_on") - length(replace("goals"."target_on", '-', '')) = 2
      and "goals"."target_on" not glob '*[^0-9-]*' and date("goals"."target_on", '+0 days') is "goals"."target_on")),
	CONSTRAINT "goals_archived_boolean" CHECK("goals"."archived" in (0, 1)),
	CONSTRAINT "goals_sort_order_integer" CHECK("goals"."sort_order" is null or typeof("goals"."sort_order") = 'integer'),
	CONSTRAINT "goals_created_at_timestamp" CHECK("goals"."created_at" is null or typeof("goals"."created_at") = 'integer'),
	CONSTRAINT "goals_updated_at_timestamp" CHECK("goals"."updated_at" is null or typeof("goals"."updated_at") = 'integer'),
	CONSTRAINT "goals_measure" CHECK("goals"."measure" in ('emergency_fund', 'net_worth', 'cash', 'investments', 'manual')),
	CONSTRAINT "goals_target_positive" CHECK(cast("goals"."target" as numeric) > 0),
	CONSTRAINT "goals_saved_nonnegative" CHECK("goals"."saved" is null or cast("goals"."saved" as numeric) >= 0)
);
--> statement-breakpoint
CREATE TABLE `holdings` (
	`id` text PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random()) % 4 + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))) NOT NULL,
	`asset_class` text NOT NULL,
	`name` text NOT NULL,
	`symbol` text,
	`platform` text,
	`quantity` text NOT NULL,
	`avg_cost` text NOT NULL,
	`currency` text(3) DEFAULT 'PHP' NOT NULL,
	`price_source` text DEFAULT 'manual' NOT NULL,
	`price_ref` text,
	`last_price` text,
	`price_updated_at` integer,
	`archived` integer DEFAULT false NOT NULL,
	`notes` text,
	`statement_source` text,
	`statement_as_of` text,
	`created_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	CONSTRAINT "holdings_id_uuid" CHECK("holdings"."id" is null or (typeof("holdings"."id") = 'text' and length("holdings"."id") = 36
      and substr("holdings"."id", 9, 1) = '-' and substr("holdings"."id", 14, 1) = '-' and substr("holdings"."id", 19, 1) = '-' and substr("holdings"."id", 24, 1) = '-'
      and length("holdings"."id") - length(replace("holdings"."id", '-', '')) = 4
      and "holdings"."id" not glob '*[^0-9a-fA-F-]*')),
	CONSTRAINT "holdings_asset_class_enum" CHECK("holdings"."asset_class" in ('stock', 'etf', 'crypto', 'fund', 'bond', 'cash', 'real_estate', 'other')),
	CONSTRAINT "holdings_price_source_enum" CHECK("holdings"."price_source" in ('manual', 'coingecko', 'finnhub')),
	CONSTRAINT "holdings_currency_format" CHECK(length("holdings"."currency") = 3 and "holdings"."currency" not glob '*[^A-Z]*'),
	CONSTRAINT "holdings_quantity_decimal" CHECK("holdings"."quantity" is null or (typeof("holdings"."quantity") = 'text' and length("holdings"."quantity") > 0 and "holdings"."quantity" <> '-' and "holdings"."quantity" not glob '*[^0-9.-]*'
    and "holdings"."quantity" not glob '*.*.*' and substr("holdings"."quantity", 2) not glob '*[^0-9.]*' and "holdings"."quantity" not glob '.*'
    and "holdings"."quantity" not glob '-.*' and "holdings"."quantity" not glob '*.' and "holdings"."quantity" not glob '0[0-9]*' and "holdings"."quantity" not glob '-0[0-9]*')),
	CONSTRAINT "holdings_avg_cost_decimal" CHECK("holdings"."avg_cost" is null or (typeof("holdings"."avg_cost") = 'text' and length("holdings"."avg_cost") > 0 and "holdings"."avg_cost" <> '-' and "holdings"."avg_cost" not glob '*[^0-9.-]*'
    and "holdings"."avg_cost" not glob '*.*.*' and substr("holdings"."avg_cost", 2) not glob '*[^0-9.]*' and "holdings"."avg_cost" not glob '.*'
    and "holdings"."avg_cost" not glob '-.*' and "holdings"."avg_cost" not glob '*.' and "holdings"."avg_cost" not glob '0[0-9]*' and "holdings"."avg_cost" not glob '-0[0-9]*')),
	CONSTRAINT "holdings_last_price_decimal" CHECK("holdings"."last_price" is null or (typeof("holdings"."last_price") = 'text' and length("holdings"."last_price") > 0 and "holdings"."last_price" <> '-' and "holdings"."last_price" not glob '*[^0-9.-]*'
    and "holdings"."last_price" not glob '*.*.*' and substr("holdings"."last_price", 2) not glob '*[^0-9.]*' and "holdings"."last_price" not glob '.*'
    and "holdings"."last_price" not glob '-.*' and "holdings"."last_price" not glob '*.' and "holdings"."last_price" not glob '0[0-9]*' and "holdings"."last_price" not glob '-0[0-9]*')),
	CONSTRAINT "holdings_statement_as_of_iso_date" CHECK("holdings"."statement_as_of" is null or (typeof("holdings"."statement_as_of") = 'text' and length("holdings"."statement_as_of") = 10
      and substr("holdings"."statement_as_of", 5, 1) = '-' and substr("holdings"."statement_as_of", 8, 1) = '-'
      and length("holdings"."statement_as_of") - length(replace("holdings"."statement_as_of", '-', '')) = 2
      and "holdings"."statement_as_of" not glob '*[^0-9-]*' and date("holdings"."statement_as_of", '+0 days') is "holdings"."statement_as_of")),
	CONSTRAINT "holdings_archived_boolean" CHECK("holdings"."archived" in (0, 1)),
	CONSTRAINT "holdings_price_updated_at_timestamp" CHECK("holdings"."price_updated_at" is null or typeof("holdings"."price_updated_at") = 'integer'),
	CONSTRAINT "holdings_created_at_timestamp" CHECK("holdings"."created_at" is null or typeof("holdings"."created_at") = 'integer'),
	CONSTRAINT "holdings_updated_at_timestamp" CHECK("holdings"."updated_at" is null or typeof("holdings"."updated_at") = 'integer'),
	CONSTRAINT "holdings_quantity_nonnegative" CHECK(cast("holdings"."quantity" as numeric) >= 0),
	CONSTRAINT "holdings_avg_cost_nonnegative" CHECK(cast("holdings"."avg_cost" as numeric) >= 0),
	CONSTRAINT "holdings_last_price_nonnegative" CHECK("holdings"."last_price" is null or cast("holdings"."last_price" as numeric) >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `holdings_statement_currency_unique` ON `holdings` (`statement_source`,`currency`);--> statement-breakpoint
CREATE TABLE `imported_entries` (
	`id` text PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random()) % 4 + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))) NOT NULL,
	`provider` text NOT NULL,
	`account_key` text NOT NULL,
	`external_id` text NOT NULL,
	`occurred_on` text NOT NULL,
	`kind` text NOT NULL,
	`amount` text NOT NULL,
	`currency` text(30) NOT NULL,
	`description` text NOT NULL,
	`realized_pnl` text,
	`trade` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`category_id` integer,
	`transfer_id` text,
	`categorized_by` text,
	`ai_reason` text,
	`ai_suggestion` text,
	`ai_attempted_at` integer,
	`twin_cash_flow_id` text,
	`created_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`twin_cash_flow_id`) REFERENCES `cash_flows`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "imported_entries_id_uuid" CHECK("imported_entries"."id" is null or (typeof("imported_entries"."id") = 'text' and length("imported_entries"."id") = 36
      and substr("imported_entries"."id", 9, 1) = '-' and substr("imported_entries"."id", 14, 1) = '-' and substr("imported_entries"."id", 19, 1) = '-' and substr("imported_entries"."id", 24, 1) = '-'
      and length("imported_entries"."id") - length(replace("imported_entries"."id", '-', '')) = 4
      and "imported_entries"."id" not glob '*[^0-9a-fA-F-]*')),
	CONSTRAINT "imported_entries_transfer_id_uuid" CHECK("imported_entries"."transfer_id" is null or (typeof("imported_entries"."transfer_id") = 'text' and length("imported_entries"."transfer_id") = 36
      and substr("imported_entries"."transfer_id", 9, 1) = '-' and substr("imported_entries"."transfer_id", 14, 1) = '-' and substr("imported_entries"."transfer_id", 19, 1) = '-' and substr("imported_entries"."transfer_id", 24, 1) = '-'
      and length("imported_entries"."transfer_id") - length(replace("imported_entries"."transfer_id", '-', '')) = 4
      and "imported_entries"."transfer_id" not glob '*[^0-9a-fA-F-]*')),
	CONSTRAINT "imported_entries_twin_cash_flow_id_uuid" CHECK("imported_entries"."twin_cash_flow_id" is null or (typeof("imported_entries"."twin_cash_flow_id") = 'text' and length("imported_entries"."twin_cash_flow_id") = 36
      and substr("imported_entries"."twin_cash_flow_id", 9, 1) = '-' and substr("imported_entries"."twin_cash_flow_id", 14, 1) = '-' and substr("imported_entries"."twin_cash_flow_id", 19, 1) = '-' and substr("imported_entries"."twin_cash_flow_id", 24, 1) = '-'
      and length("imported_entries"."twin_cash_flow_id") - length(replace("imported_entries"."twin_cash_flow_id", '-', '')) = 4
      and "imported_entries"."twin_cash_flow_id" not glob '*[^0-9a-fA-F-]*')),
	CONSTRAINT "imported_entries_occurred_on_iso_date" CHECK("imported_entries"."occurred_on" is null or (typeof("imported_entries"."occurred_on") = 'text' and length("imported_entries"."occurred_on") = 10
      and substr("imported_entries"."occurred_on", 5, 1) = '-' and substr("imported_entries"."occurred_on", 8, 1) = '-'
      and length("imported_entries"."occurred_on") - length(replace("imported_entries"."occurred_on", '-', '')) = 2
      and "imported_entries"."occurred_on" not glob '*[^0-9-]*' and date("imported_entries"."occurred_on", '+0 days') is "imported_entries"."occurred_on")),
	CONSTRAINT "imported_entries_amount_decimal" CHECK("imported_entries"."amount" is null or (typeof("imported_entries"."amount") = 'text' and length("imported_entries"."amount") > 0 and "imported_entries"."amount" <> '-' and "imported_entries"."amount" not glob '*[^0-9.-]*'
    and "imported_entries"."amount" not glob '*.*.*' and substr("imported_entries"."amount", 2) not glob '*[^0-9.]*' and "imported_entries"."amount" not glob '.*'
    and "imported_entries"."amount" not glob '-.*' and "imported_entries"."amount" not glob '*.' and "imported_entries"."amount" not glob '0[0-9]*' and "imported_entries"."amount" not glob '-0[0-9]*')),
	CONSTRAINT "imported_entries_realized_pnl_decimal" CHECK("imported_entries"."realized_pnl" is null or (typeof("imported_entries"."realized_pnl") = 'text' and length("imported_entries"."realized_pnl") > 0 and "imported_entries"."realized_pnl" <> '-' and "imported_entries"."realized_pnl" not glob '*[^0-9.-]*'
    and "imported_entries"."realized_pnl" not glob '*.*.*' and substr("imported_entries"."realized_pnl", 2) not glob '*[^0-9.]*' and "imported_entries"."realized_pnl" not glob '.*'
    and "imported_entries"."realized_pnl" not glob '-.*' and "imported_entries"."realized_pnl" not glob '*.' and "imported_entries"."realized_pnl" not glob '0[0-9]*' and "imported_entries"."realized_pnl" not glob '-0[0-9]*')),
	CONSTRAINT "imported_entries_currency_length" CHECK("imported_entries"."currency" is null or length("imported_entries"."currency") <= 30),
	CONSTRAINT "imported_entries_trade_json" CHECK("imported_entries"."trade" is null or (typeof("imported_entries"."trade") = 'text' and json_valid("imported_entries"."trade"))),
	CONSTRAINT "imported_entries_category_id_integer" CHECK("imported_entries"."category_id" is null or typeof("imported_entries"."category_id") = 'integer'),
	CONSTRAINT "imported_entries_ai_attempted_at_timestamp" CHECK("imported_entries"."ai_attempted_at" is null or typeof("imported_entries"."ai_attempted_at") = 'integer'),
	CONSTRAINT "imported_entries_created_at_timestamp" CHECK("imported_entries"."created_at" is null or typeof("imported_entries"."created_at") = 'integer'),
	CONSTRAINT "imported_entries_updated_at_timestamp" CHECK("imported_entries"."updated_at" is null or typeof("imported_entries"."updated_at") = 'integer'),
	CONSTRAINT "imported_entries_provider" CHECK("imported_entries"."provider" in ('wise', 'binance', 'ibkr', 'maribank', 'hyperliquid', 'gotyme')),
	CONSTRAINT "imported_entries_kind" CHECK("imported_entries"."kind" in ('payment','transfer','reward','dividend','interest','fee','tax','trade','other')),
	CONSTRAINT "imported_entries_status" CHECK("imported_entries"."status" in ('pending','posted','ignored','transfer','reviewed')),
	CONSTRAINT "imported_entries_categorized_by" CHECK("imported_entries"."categorized_by" is null or "imported_entries"."categorized_by" in ('rule','ai','manual')),
	CONSTRAINT "imported_entries_ai_suggestion" CHECK("imported_entries"."ai_suggestion" is null or "imported_entries"."ai_suggestion" in ('post','transfer','investment','ignore'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `imported_entries_source_unique` ON `imported_entries` (`provider`,`account_key`,`external_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `imported_entries_twin_unique` ON `imported_entries` (`twin_cash_flow_id`);--> statement-breakpoint
CREATE INDEX `imported_entries_status_date_idx` ON `imported_entries` (`status`,`occurred_on`);--> statement-breakpoint
CREATE INDEX `imported_entries_transfer_idx` ON `imported_entries` (`transfer_id`);--> statement-breakpoint
CREATE INDEX `imported_entries_binance_trades_idx` ON `imported_entries` (`account_key`,`updated_at`) WHERE "imported_entries"."provider" = 'binance' and "imported_entries"."trade" is not null;--> statement-breakpoint
CREATE TABLE `investment_reports` (
	`id` text PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random()) % 4 + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))) NOT NULL,
	`provider` text NOT NULL,
	`file_hash` text NOT NULL,
	`accounts` text NOT NULL,
	`from_date` text NOT NULL,
	`to_date` text NOT NULL,
	`entries` integer NOT NULL,
	`created_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	CONSTRAINT "investment_reports_id_uuid" CHECK("investment_reports"."id" is null or (typeof("investment_reports"."id") = 'text' and length("investment_reports"."id") = 36
      and substr("investment_reports"."id", 9, 1) = '-' and substr("investment_reports"."id", 14, 1) = '-' and substr("investment_reports"."id", 19, 1) = '-' and substr("investment_reports"."id", 24, 1) = '-'
      and length("investment_reports"."id") - length(replace("investment_reports"."id", '-', '')) = 4
      and "investment_reports"."id" not glob '*[^0-9a-fA-F-]*')),
	CONSTRAINT "investment_reports_accounts_json" CHECK("investment_reports"."accounts" is null or (typeof("investment_reports"."accounts") = 'text' and json_valid("investment_reports"."accounts"))),
	CONSTRAINT "investment_reports_from_date_iso_date" CHECK("investment_reports"."from_date" is null or (typeof("investment_reports"."from_date") = 'text' and length("investment_reports"."from_date") = 10
      and substr("investment_reports"."from_date", 5, 1) = '-' and substr("investment_reports"."from_date", 8, 1) = '-'
      and length("investment_reports"."from_date") - length(replace("investment_reports"."from_date", '-', '')) = 2
      and "investment_reports"."from_date" not glob '*[^0-9-]*' and date("investment_reports"."from_date", '+0 days') is "investment_reports"."from_date")),
	CONSTRAINT "investment_reports_to_date_iso_date" CHECK("investment_reports"."to_date" is null or (typeof("investment_reports"."to_date") = 'text' and length("investment_reports"."to_date") = 10
      and substr("investment_reports"."to_date", 5, 1) = '-' and substr("investment_reports"."to_date", 8, 1) = '-'
      and length("investment_reports"."to_date") - length(replace("investment_reports"."to_date", '-', '')) = 2
      and "investment_reports"."to_date" not glob '*[^0-9-]*' and date("investment_reports"."to_date", '+0 days') is "investment_reports"."to_date")),
	CONSTRAINT "investment_reports_entries_integer" CHECK("investment_reports"."entries" is null or typeof("investment_reports"."entries") = 'integer'),
	CONSTRAINT "investment_reports_created_at_timestamp" CHECK("investment_reports"."created_at" is null or typeof("investment_reports"."created_at") = 'integer')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `investment_reports_file_unique` ON `investment_reports` (`provider`,`file_hash`);--> statement-breakpoint
CREATE TABLE `investment_syncs` (
	`id` text PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random()) % 4 + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))) NOT NULL,
	`account_key` text NOT NULL,
	`scope` text NOT NULL,
	`from_date` text NOT NULL,
	`to_date` text NOT NULL,
	`cursor` text NOT NULL,
	`completed_at` integer,
	`last_synced_at` integer,
	`enabled` integer DEFAULT true NOT NULL,
	`error` text,
	`lease` text,
	`lease_expires_at` integer,
	`created_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	CONSTRAINT "investment_syncs_id_uuid" CHECK("investment_syncs"."id" is null or (typeof("investment_syncs"."id") = 'text' and length("investment_syncs"."id") = 36
      and substr("investment_syncs"."id", 9, 1) = '-' and substr("investment_syncs"."id", 14, 1) = '-' and substr("investment_syncs"."id", 19, 1) = '-' and substr("investment_syncs"."id", 24, 1) = '-'
      and length("investment_syncs"."id") - length(replace("investment_syncs"."id", '-', '')) = 4
      and "investment_syncs"."id" not glob '*[^0-9a-fA-F-]*')),
	CONSTRAINT "investment_syncs_lease_uuid" CHECK("investment_syncs"."lease" is null or (typeof("investment_syncs"."lease") = 'text' and length("investment_syncs"."lease") = 36
      and substr("investment_syncs"."lease", 9, 1) = '-' and substr("investment_syncs"."lease", 14, 1) = '-' and substr("investment_syncs"."lease", 19, 1) = '-' and substr("investment_syncs"."lease", 24, 1) = '-'
      and length("investment_syncs"."lease") - length(replace("investment_syncs"."lease", '-', '')) = 4
      and "investment_syncs"."lease" not glob '*[^0-9a-fA-F-]*')),
	CONSTRAINT "investment_syncs_from_date_iso_date" CHECK("investment_syncs"."from_date" is null or (typeof("investment_syncs"."from_date") = 'text' and length("investment_syncs"."from_date") = 10
      and substr("investment_syncs"."from_date", 5, 1) = '-' and substr("investment_syncs"."from_date", 8, 1) = '-'
      and length("investment_syncs"."from_date") - length(replace("investment_syncs"."from_date", '-', '')) = 2
      and "investment_syncs"."from_date" not glob '*[^0-9-]*' and date("investment_syncs"."from_date", '+0 days') is "investment_syncs"."from_date")),
	CONSTRAINT "investment_syncs_to_date_iso_date" CHECK("investment_syncs"."to_date" is null or (typeof("investment_syncs"."to_date") = 'text' and length("investment_syncs"."to_date") = 10
      and substr("investment_syncs"."to_date", 5, 1) = '-' and substr("investment_syncs"."to_date", 8, 1) = '-'
      and length("investment_syncs"."to_date") - length(replace("investment_syncs"."to_date", '-', '')) = 2
      and "investment_syncs"."to_date" not glob '*[^0-9-]*' and date("investment_syncs"."to_date", '+0 days') is "investment_syncs"."to_date")),
	CONSTRAINT "investment_syncs_completed_at_timestamp" CHECK("investment_syncs"."completed_at" is null or typeof("investment_syncs"."completed_at") = 'integer'),
	CONSTRAINT "investment_syncs_last_synced_at_timestamp" CHECK("investment_syncs"."last_synced_at" is null or typeof("investment_syncs"."last_synced_at") = 'integer'),
	CONSTRAINT "investment_syncs_enabled_boolean" CHECK("investment_syncs"."enabled" in (0, 1)),
	CONSTRAINT "investment_syncs_lease_expires_at_timestamp" CHECK("investment_syncs"."lease_expires_at" is null or typeof("investment_syncs"."lease_expires_at") = 'integer'),
	CONSTRAINT "investment_syncs_created_at_timestamp" CHECK("investment_syncs"."created_at" is null or typeof("investment_syncs"."created_at") = 'integer'),
	CONSTRAINT "investment_syncs_updated_at_timestamp" CHECK("investment_syncs"."updated_at" is null or typeof("investment_syncs"."updated_at") = 'integer')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `investment_syncs_account_scope_unique` ON `investment_syncs` (`account_key`,`scope`);--> statement-breakpoint
CREATE TABLE `liabilities` (
	`id` text PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random()) % 4 + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))) NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`lender` text,
	`balance` text NOT NULL,
	`currency` text(3) DEFAULT 'PHP' NOT NULL,
	`credit_limit` text,
	`interest_rate` text,
	`due_day` integer,
	`min_payment` text,
	`archived` integer DEFAULT false NOT NULL,
	`notes` text,
	`created_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	CONSTRAINT "liabilities_id_uuid" CHECK("liabilities"."id" is null or (typeof("liabilities"."id") = 'text' and length("liabilities"."id") = 36
      and substr("liabilities"."id", 9, 1) = '-' and substr("liabilities"."id", 14, 1) = '-' and substr("liabilities"."id", 19, 1) = '-' and substr("liabilities"."id", 24, 1) = '-'
      and length("liabilities"."id") - length(replace("liabilities"."id", '-', '')) = 4
      and "liabilities"."id" not glob '*[^0-9a-fA-F-]*')),
	CONSTRAINT "liabilities_kind_enum" CHECK("liabilities"."kind" in ('credit_card', 'loan', 'bnpl', 'other')),
	CONSTRAINT "liabilities_balance_decimal" CHECK("liabilities"."balance" is null or (typeof("liabilities"."balance") = 'text' and length("liabilities"."balance") > 0 and "liabilities"."balance" <> '-' and "liabilities"."balance" not glob '*[^0-9.-]*'
    and "liabilities"."balance" not glob '*.*.*' and substr("liabilities"."balance", 2) not glob '*[^0-9.]*' and "liabilities"."balance" not glob '.*'
    and "liabilities"."balance" not glob '-.*' and "liabilities"."balance" not glob '*.' and "liabilities"."balance" not glob '0[0-9]*' and "liabilities"."balance" not glob '-0[0-9]*' and instr("liabilities"."balance", '.') > 0 and length("liabilities"."balance") - instr("liabilities"."balance", '.') = 2 and instr("liabilities"."balance", '.') - 1 - (substr("liabilities"."balance", 1, 1) = '-') <= 12)),
	CONSTRAINT "liabilities_credit_limit_decimal" CHECK("liabilities"."credit_limit" is null or (typeof("liabilities"."credit_limit") = 'text' and length("liabilities"."credit_limit") > 0 and "liabilities"."credit_limit" <> '-' and "liabilities"."credit_limit" not glob '*[^0-9.-]*'
    and "liabilities"."credit_limit" not glob '*.*.*' and substr("liabilities"."credit_limit", 2) not glob '*[^0-9.]*' and "liabilities"."credit_limit" not glob '.*'
    and "liabilities"."credit_limit" not glob '-.*' and "liabilities"."credit_limit" not glob '*.' and "liabilities"."credit_limit" not glob '0[0-9]*' and "liabilities"."credit_limit" not glob '-0[0-9]*' and instr("liabilities"."credit_limit", '.') > 0 and length("liabilities"."credit_limit") - instr("liabilities"."credit_limit", '.') = 2 and instr("liabilities"."credit_limit", '.') - 1 - (substr("liabilities"."credit_limit", 1, 1) = '-') <= 12)),
	CONSTRAINT "liabilities_interest_rate_decimal" CHECK("liabilities"."interest_rate" is null or (typeof("liabilities"."interest_rate") = 'text' and length("liabilities"."interest_rate") > 0 and "liabilities"."interest_rate" <> '-' and "liabilities"."interest_rate" not glob '*[^0-9.-]*'
    and "liabilities"."interest_rate" not glob '*.*.*' and substr("liabilities"."interest_rate", 2) not glob '*[^0-9.]*' and "liabilities"."interest_rate" not glob '.*'
    and "liabilities"."interest_rate" not glob '-.*' and "liabilities"."interest_rate" not glob '*.' and "liabilities"."interest_rate" not glob '0[0-9]*' and "liabilities"."interest_rate" not glob '-0[0-9]*' and instr("liabilities"."interest_rate", '.') > 0 and length("liabilities"."interest_rate") - instr("liabilities"."interest_rate", '.') = 3 and instr("liabilities"."interest_rate", '.') - 1 - (substr("liabilities"."interest_rate", 1, 1) = '-') <= 4)),
	CONSTRAINT "liabilities_min_payment_decimal" CHECK("liabilities"."min_payment" is null or (typeof("liabilities"."min_payment") = 'text' and length("liabilities"."min_payment") > 0 and "liabilities"."min_payment" <> '-' and "liabilities"."min_payment" not glob '*[^0-9.-]*'
    and "liabilities"."min_payment" not glob '*.*.*' and substr("liabilities"."min_payment", 2) not glob '*[^0-9.]*' and "liabilities"."min_payment" not glob '.*'
    and "liabilities"."min_payment" not glob '-.*' and "liabilities"."min_payment" not glob '*.' and "liabilities"."min_payment" not glob '0[0-9]*' and "liabilities"."min_payment" not glob '-0[0-9]*' and instr("liabilities"."min_payment", '.') > 0 and length("liabilities"."min_payment") - instr("liabilities"."min_payment", '.') = 2 and instr("liabilities"."min_payment", '.') - 1 - (substr("liabilities"."min_payment", 1, 1) = '-') <= 12)),
	CONSTRAINT "liabilities_due_day_integer" CHECK("liabilities"."due_day" is null or typeof("liabilities"."due_day") = 'integer'),
	CONSTRAINT "liabilities_archived_boolean" CHECK("liabilities"."archived" in (0, 1)),
	CONSTRAINT "liabilities_currency_format" CHECK(length("liabilities"."currency") = 3 and "liabilities"."currency" not glob '*[^A-Z]*'),
	CONSTRAINT "liabilities_created_at_timestamp" CHECK("liabilities"."created_at" is null or typeof("liabilities"."created_at") = 'integer'),
	CONSTRAINT "liabilities_updated_at_timestamp" CHECK("liabilities"."updated_at" is null or typeof("liabilities"."updated_at") = 'integer'),
	CONSTRAINT "liabilities_balance_nonnegative" CHECK(cast("liabilities"."balance" as numeric) >= 0),
	CONSTRAINT "liabilities_due_day_range" CHECK("liabilities"."due_day" is null or "liabilities"."due_day" between 1 and 31)
);
--> statement-breakpoint
CREATE TABLE `login_attempts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`ip_hash` text NOT NULL,
	`success` integer NOT NULL,
	`created_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	CONSTRAINT "login_attempts_id_integer" CHECK("login_attempts"."id" is null or typeof("login_attempts"."id") = 'integer'),
	CONSTRAINT "login_attempts_success_boolean" CHECK("login_attempts"."success" in (0, 1)),
	CONSTRAINT "login_attempts_created_at_timestamp" CHECK("login_attempts"."created_at" is null or typeof("login_attempts"."created_at") = 'integer')
);
--> statement-breakpoint
CREATE INDEX `login_attempts_ip_hash_created_at_idx` ON `login_attempts` (`ip_hash`,`created_at`);--> statement-breakpoint
CREATE INDEX `login_attempts_created_at_idx` ON `login_attempts` (`created_at`);--> statement-breakpoint
CREATE TABLE `net_worth_snapshots` (
	`snapshot_date` text PRIMARY KEY NOT NULL,
	`assets_php` text NOT NULL,
	`liabilities_php` text NOT NULL,
	`net_worth_php` text NOT NULL,
	`invested_php` text NOT NULL,
	`by_class` text NOT NULL,
	`updated_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	CONSTRAINT "net_worth_snapshots_snapshot_date_iso_date" CHECK("net_worth_snapshots"."snapshot_date" is null or (typeof("net_worth_snapshots"."snapshot_date") = 'text' and length("net_worth_snapshots"."snapshot_date") = 10
      and substr("net_worth_snapshots"."snapshot_date", 5, 1) = '-' and substr("net_worth_snapshots"."snapshot_date", 8, 1) = '-'
      and length("net_worth_snapshots"."snapshot_date") - length(replace("net_worth_snapshots"."snapshot_date", '-', '')) = 2
      and "net_worth_snapshots"."snapshot_date" not glob '*[^0-9-]*' and date("net_worth_snapshots"."snapshot_date", '+0 days') is "net_worth_snapshots"."snapshot_date")),
	CONSTRAINT "net_worth_snapshots_assets_php_decimal" CHECK("net_worth_snapshots"."assets_php" is null or (typeof("net_worth_snapshots"."assets_php") = 'text' and length("net_worth_snapshots"."assets_php") > 0 and "net_worth_snapshots"."assets_php" <> '-' and "net_worth_snapshots"."assets_php" not glob '*[^0-9.-]*'
    and "net_worth_snapshots"."assets_php" not glob '*.*.*' and substr("net_worth_snapshots"."assets_php", 2) not glob '*[^0-9.]*' and "net_worth_snapshots"."assets_php" not glob '.*'
    and "net_worth_snapshots"."assets_php" not glob '-.*' and "net_worth_snapshots"."assets_php" not glob '*.' and "net_worth_snapshots"."assets_php" not glob '0[0-9]*' and "net_worth_snapshots"."assets_php" not glob '-0[0-9]*' and instr("net_worth_snapshots"."assets_php", '.') > 0 and length("net_worth_snapshots"."assets_php") - instr("net_worth_snapshots"."assets_php", '.') = 2 and instr("net_worth_snapshots"."assets_php", '.') - 1 - (substr("net_worth_snapshots"."assets_php", 1, 1) = '-') <= 16)),
	CONSTRAINT "net_worth_snapshots_liabilities_php_decimal" CHECK("net_worth_snapshots"."liabilities_php" is null or (typeof("net_worth_snapshots"."liabilities_php") = 'text' and length("net_worth_snapshots"."liabilities_php") > 0 and "net_worth_snapshots"."liabilities_php" <> '-' and "net_worth_snapshots"."liabilities_php" not glob '*[^0-9.-]*'
    and "net_worth_snapshots"."liabilities_php" not glob '*.*.*' and substr("net_worth_snapshots"."liabilities_php", 2) not glob '*[^0-9.]*' and "net_worth_snapshots"."liabilities_php" not glob '.*'
    and "net_worth_snapshots"."liabilities_php" not glob '-.*' and "net_worth_snapshots"."liabilities_php" not glob '*.' and "net_worth_snapshots"."liabilities_php" not glob '0[0-9]*' and "net_worth_snapshots"."liabilities_php" not glob '-0[0-9]*' and instr("net_worth_snapshots"."liabilities_php", '.') > 0 and length("net_worth_snapshots"."liabilities_php") - instr("net_worth_snapshots"."liabilities_php", '.') = 2 and instr("net_worth_snapshots"."liabilities_php", '.') - 1 - (substr("net_worth_snapshots"."liabilities_php", 1, 1) = '-') <= 16)),
	CONSTRAINT "net_worth_snapshots_net_worth_php_decimal" CHECK("net_worth_snapshots"."net_worth_php" is null or (typeof("net_worth_snapshots"."net_worth_php") = 'text' and length("net_worth_snapshots"."net_worth_php") > 0 and "net_worth_snapshots"."net_worth_php" <> '-' and "net_worth_snapshots"."net_worth_php" not glob '*[^0-9.-]*'
    and "net_worth_snapshots"."net_worth_php" not glob '*.*.*' and substr("net_worth_snapshots"."net_worth_php", 2) not glob '*[^0-9.]*' and "net_worth_snapshots"."net_worth_php" not glob '.*'
    and "net_worth_snapshots"."net_worth_php" not glob '-.*' and "net_worth_snapshots"."net_worth_php" not glob '*.' and "net_worth_snapshots"."net_worth_php" not glob '0[0-9]*' and "net_worth_snapshots"."net_worth_php" not glob '-0[0-9]*' and instr("net_worth_snapshots"."net_worth_php", '.') > 0 and length("net_worth_snapshots"."net_worth_php") - instr("net_worth_snapshots"."net_worth_php", '.') = 2 and instr("net_worth_snapshots"."net_worth_php", '.') - 1 - (substr("net_worth_snapshots"."net_worth_php", 1, 1) = '-') <= 16)),
	CONSTRAINT "net_worth_snapshots_invested_php_decimal" CHECK("net_worth_snapshots"."invested_php" is null or (typeof("net_worth_snapshots"."invested_php") = 'text' and length("net_worth_snapshots"."invested_php") > 0 and "net_worth_snapshots"."invested_php" <> '-' and "net_worth_snapshots"."invested_php" not glob '*[^0-9.-]*'
    and "net_worth_snapshots"."invested_php" not glob '*.*.*' and substr("net_worth_snapshots"."invested_php", 2) not glob '*[^0-9.]*' and "net_worth_snapshots"."invested_php" not glob '.*'
    and "net_worth_snapshots"."invested_php" not glob '-.*' and "net_worth_snapshots"."invested_php" not glob '*.' and "net_worth_snapshots"."invested_php" not glob '0[0-9]*' and "net_worth_snapshots"."invested_php" not glob '-0[0-9]*' and instr("net_worth_snapshots"."invested_php", '.') > 0 and length("net_worth_snapshots"."invested_php") - instr("net_worth_snapshots"."invested_php", '.') = 2 and instr("net_worth_snapshots"."invested_php", '.') - 1 - (substr("net_worth_snapshots"."invested_php", 1, 1) = '-') <= 16)),
	CONSTRAINT "net_worth_snapshots_by_class_json" CHECK("net_worth_snapshots"."by_class" is null or (typeof("net_worth_snapshots"."by_class") = 'text' and json_valid("net_worth_snapshots"."by_class"))),
	CONSTRAINT "net_worth_snapshots_updated_at_timestamp" CHECK("net_worth_snapshots"."updated_at" is null or typeof("net_worth_snapshots"."updated_at") = 'integer')
);
--> statement-breakpoint
CREATE TABLE `notification_dismissals` (
	`key` text PRIMARY KEY NOT NULL,
	`dismissed_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	CONSTRAINT "notification_dismissals_dismissed_at_timestamp" CHECK("notification_dismissals"."dismissed_at" is null or typeof("notification_dismissals"."dismissed_at") = 'integer')
);
--> statement-breakpoint
CREATE TABLE `portfolio_snapshots` (
	`provider` text NOT NULL,
	`snapshot_date` text NOT NULL,
	`value_usd` text NOT NULL,
	`cost_usd` text,
	`pnl_usd` text,
	`source` text NOT NULL,
	`updated_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	PRIMARY KEY(`provider`, `snapshot_date`),
	CONSTRAINT "portfolio_snapshots_snapshot_date_iso_date" CHECK("portfolio_snapshots"."snapshot_date" is null or (typeof("portfolio_snapshots"."snapshot_date") = 'text' and length("portfolio_snapshots"."snapshot_date") = 10
      and substr("portfolio_snapshots"."snapshot_date", 5, 1) = '-' and substr("portfolio_snapshots"."snapshot_date", 8, 1) = '-'
      and length("portfolio_snapshots"."snapshot_date") - length(replace("portfolio_snapshots"."snapshot_date", '-', '')) = 2
      and "portfolio_snapshots"."snapshot_date" not glob '*[^0-9-]*' and date("portfolio_snapshots"."snapshot_date", '+0 days') is "portfolio_snapshots"."snapshot_date")),
	CONSTRAINT "portfolio_snapshots_value_usd_decimal" CHECK("portfolio_snapshots"."value_usd" is null or (typeof("portfolio_snapshots"."value_usd") = 'text' and length("portfolio_snapshots"."value_usd") > 0 and "portfolio_snapshots"."value_usd" <> '-' and "portfolio_snapshots"."value_usd" not glob '*[^0-9.-]*'
    and "portfolio_snapshots"."value_usd" not glob '*.*.*' and substr("portfolio_snapshots"."value_usd", 2) not glob '*[^0-9.]*' and "portfolio_snapshots"."value_usd" not glob '.*'
    and "portfolio_snapshots"."value_usd" not glob '-.*' and "portfolio_snapshots"."value_usd" not glob '*.' and "portfolio_snapshots"."value_usd" not glob '0[0-9]*' and "portfolio_snapshots"."value_usd" not glob '-0[0-9]*' and instr("portfolio_snapshots"."value_usd", '.') > 0 and length("portfolio_snapshots"."value_usd") - instr("portfolio_snapshots"."value_usd", '.') = 2 and instr("portfolio_snapshots"."value_usd", '.') - 1 - (substr("portfolio_snapshots"."value_usd", 1, 1) = '-') <= 16)),
	CONSTRAINT "portfolio_snapshots_cost_usd_decimal" CHECK("portfolio_snapshots"."cost_usd" is null or (typeof("portfolio_snapshots"."cost_usd") = 'text' and length("portfolio_snapshots"."cost_usd") > 0 and "portfolio_snapshots"."cost_usd" <> '-' and "portfolio_snapshots"."cost_usd" not glob '*[^0-9.-]*'
    and "portfolio_snapshots"."cost_usd" not glob '*.*.*' and substr("portfolio_snapshots"."cost_usd", 2) not glob '*[^0-9.]*' and "portfolio_snapshots"."cost_usd" not glob '.*'
    and "portfolio_snapshots"."cost_usd" not glob '-.*' and "portfolio_snapshots"."cost_usd" not glob '*.' and "portfolio_snapshots"."cost_usd" not glob '0[0-9]*' and "portfolio_snapshots"."cost_usd" not glob '-0[0-9]*' and instr("portfolio_snapshots"."cost_usd", '.') > 0 and length("portfolio_snapshots"."cost_usd") - instr("portfolio_snapshots"."cost_usd", '.') = 2 and instr("portfolio_snapshots"."cost_usd", '.') - 1 - (substr("portfolio_snapshots"."cost_usd", 1, 1) = '-') <= 16)),
	CONSTRAINT "portfolio_snapshots_pnl_usd_decimal" CHECK("portfolio_snapshots"."pnl_usd" is null or (typeof("portfolio_snapshots"."pnl_usd") = 'text' and length("portfolio_snapshots"."pnl_usd") > 0 and "portfolio_snapshots"."pnl_usd" <> '-' and "portfolio_snapshots"."pnl_usd" not glob '*[^0-9.-]*'
    and "portfolio_snapshots"."pnl_usd" not glob '*.*.*' and substr("portfolio_snapshots"."pnl_usd", 2) not glob '*[^0-9.]*' and "portfolio_snapshots"."pnl_usd" not glob '.*'
    and "portfolio_snapshots"."pnl_usd" not glob '-.*' and "portfolio_snapshots"."pnl_usd" not glob '*.' and "portfolio_snapshots"."pnl_usd" not glob '0[0-9]*' and "portfolio_snapshots"."pnl_usd" not glob '-0[0-9]*' and instr("portfolio_snapshots"."pnl_usd", '.') > 0 and length("portfolio_snapshots"."pnl_usd") - instr("portfolio_snapshots"."pnl_usd", '.') = 2 and instr("portfolio_snapshots"."pnl_usd", '.') - 1 - (substr("portfolio_snapshots"."pnl_usd", 1, 1) = '-') <= 16)),
	CONSTRAINT "portfolio_snapshots_updated_at_timestamp" CHECK("portfolio_snapshots"."updated_at" is null or typeof("portfolio_snapshots"."updated_at") = 'integer'),
	CONSTRAINT "portfolio_snapshots_provider" CHECK("portfolio_snapshots"."provider" in ('binance', 'ibkr', 'hyperliquid')),
	CONSTRAINT "portfolio_snapshots_source" CHECK("portfolio_snapshots"."source" in ('balances', 'nav'))
);
--> statement-breakpoint
CREATE TABLE `recurring_cash_flows` (
	`id` text PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random()) % 4 + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))) NOT NULL,
	`kind` text NOT NULL,
	`amount` text NOT NULL,
	`currency` text(3) DEFAULT 'PHP' NOT NULL,
	`category_id` integer NOT NULL,
	`description` text NOT NULL,
	`account` text,
	`notes` text,
	`frequency` text NOT NULL,
	`start_on` text NOT NULL,
	`second_day` integer,
	`end_on` text,
	`next_on` text,
	`handled_on` text DEFAULT '[]' NOT NULL,
	`auto_post` integer DEFAULT true NOT NULL,
	`paused` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "recurring_cash_flows_id_uuid" CHECK("recurring_cash_flows"."id" is null or (typeof("recurring_cash_flows"."id") = 'text' and length("recurring_cash_flows"."id") = 36
      and substr("recurring_cash_flows"."id", 9, 1) = '-' and substr("recurring_cash_flows"."id", 14, 1) = '-' and substr("recurring_cash_flows"."id", 19, 1) = '-' and substr("recurring_cash_flows"."id", 24, 1) = '-'
      and length("recurring_cash_flows"."id") - length(replace("recurring_cash_flows"."id", '-', '')) = 4
      and "recurring_cash_flows"."id" not glob '*[^0-9a-fA-F-]*')),
	CONSTRAINT "recurring_cash_flows_kind_enum" CHECK("recurring_cash_flows"."kind" in ('income', 'expense')),
	CONSTRAINT "recurring_cash_flows_frequency_enum" CHECK("recurring_cash_flows"."frequency" in ('weekly', 'biweekly', 'semimonthly', 'monthly', 'quarterly', 'semiannual', 'yearly')),
	CONSTRAINT "recurring_cash_flows_amount_decimal" CHECK("recurring_cash_flows"."amount" is null or (typeof("recurring_cash_flows"."amount") = 'text' and length("recurring_cash_flows"."amount") > 0 and "recurring_cash_flows"."amount" <> '-' and "recurring_cash_flows"."amount" not glob '*[^0-9.-]*'
    and "recurring_cash_flows"."amount" not glob '*.*.*' and substr("recurring_cash_flows"."amount", 2) not glob '*[^0-9.]*' and "recurring_cash_flows"."amount" not glob '.*'
    and "recurring_cash_flows"."amount" not glob '-.*' and "recurring_cash_flows"."amount" not glob '*.' and "recurring_cash_flows"."amount" not glob '0[0-9]*' and "recurring_cash_flows"."amount" not glob '-0[0-9]*' and instr("recurring_cash_flows"."amount", '.') > 0 and length("recurring_cash_flows"."amount") - instr("recurring_cash_flows"."amount", '.') = 2 and instr("recurring_cash_flows"."amount", '.') - 1 - (substr("recurring_cash_flows"."amount", 1, 1) = '-') <= 12)),
	CONSTRAINT "recurring_cash_flows_category_id_integer" CHECK("recurring_cash_flows"."category_id" is null or typeof("recurring_cash_flows"."category_id") = 'integer'),
	CONSTRAINT "recurring_cash_flows_second_day_integer" CHECK("recurring_cash_flows"."second_day" is null or typeof("recurring_cash_flows"."second_day") = 'integer'),
	CONSTRAINT "recurring_cash_flows_start_on_iso_date" CHECK("recurring_cash_flows"."start_on" is null or (typeof("recurring_cash_flows"."start_on") = 'text' and length("recurring_cash_flows"."start_on") = 10
      and substr("recurring_cash_flows"."start_on", 5, 1) = '-' and substr("recurring_cash_flows"."start_on", 8, 1) = '-'
      and length("recurring_cash_flows"."start_on") - length(replace("recurring_cash_flows"."start_on", '-', '')) = 2
      and "recurring_cash_flows"."start_on" not glob '*[^0-9-]*' and date("recurring_cash_flows"."start_on", '+0 days') is "recurring_cash_flows"."start_on")),
	CONSTRAINT "recurring_cash_flows_end_on_iso_date" CHECK("recurring_cash_flows"."end_on" is null or (typeof("recurring_cash_flows"."end_on") = 'text' and length("recurring_cash_flows"."end_on") = 10
      and substr("recurring_cash_flows"."end_on", 5, 1) = '-' and substr("recurring_cash_flows"."end_on", 8, 1) = '-'
      and length("recurring_cash_flows"."end_on") - length(replace("recurring_cash_flows"."end_on", '-', '')) = 2
      and "recurring_cash_flows"."end_on" not glob '*[^0-9-]*' and date("recurring_cash_flows"."end_on", '+0 days') is "recurring_cash_flows"."end_on")),
	CONSTRAINT "recurring_cash_flows_next_on_iso_date" CHECK("recurring_cash_flows"."next_on" is null or (typeof("recurring_cash_flows"."next_on") = 'text' and length("recurring_cash_flows"."next_on") = 10
      and substr("recurring_cash_flows"."next_on", 5, 1) = '-' and substr("recurring_cash_flows"."next_on", 8, 1) = '-'
      and length("recurring_cash_flows"."next_on") - length(replace("recurring_cash_flows"."next_on", '-', '')) = 2
      and "recurring_cash_flows"."next_on" not glob '*[^0-9-]*' and date("recurring_cash_flows"."next_on", '+0 days') is "recurring_cash_flows"."next_on")),
	CONSTRAINT "recurring_cash_flows_handled_on_json" CHECK("recurring_cash_flows"."handled_on" is null or (typeof("recurring_cash_flows"."handled_on") = 'text' and json_valid("recurring_cash_flows"."handled_on"))),
	CONSTRAINT "recurring_cash_flows_auto_post_boolean" CHECK("recurring_cash_flows"."auto_post" in (0, 1)),
	CONSTRAINT "recurring_cash_flows_paused_boolean" CHECK("recurring_cash_flows"."paused" in (0, 1)),
	CONSTRAINT "recurring_currency_format" CHECK(length("recurring_cash_flows"."currency") = 3 and "recurring_cash_flows"."currency" not glob '*[^A-Z]*'),
	CONSTRAINT "recurring_cash_flows_created_at_timestamp" CHECK("recurring_cash_flows"."created_at" is null or typeof("recurring_cash_flows"."created_at") = 'integer'),
	CONSTRAINT "recurring_cash_flows_updated_at_timestamp" CHECK("recurring_cash_flows"."updated_at" is null or typeof("recurring_cash_flows"."updated_at") = 'integer'),
	CONSTRAINT "recurring_amount_positive" CHECK(cast("recurring_cash_flows"."amount" as numeric) > 0),
	CONSTRAINT "recurring_second_day_range" CHECK("recurring_cash_flows"."second_day" is null or "recurring_cash_flows"."second_day" between 1 and 31),
	CONSTRAINT "recurring_end_after_start" CHECK("recurring_cash_flows"."end_on" is null or "recurring_cash_flows"."end_on" >= "recurring_cash_flows"."start_on")
);
--> statement-breakpoint
CREATE INDEX `recurring_cash_flows_next_on_idx` ON `recurring_cash_flows` (`next_on`);--> statement-breakpoint
CREATE TABLE `spot_fifo` (
	`account_key` text NOT NULL,
	`as_of` text NOT NULL,
	`symbol` text NOT NULL,
	`base_asset` text NOT NULL,
	`quote_asset` text NOT NULL,
	`bought` real NOT NULL,
	`sold` real NOT NULL,
	`remaining` real NOT NULL,
	`cost` real NOT NULL,
	`realized` real NOT NULL,
	`unmatched` integer NOT NULL,
	`external_fees` integer NOT NULL,
	PRIMARY KEY(`account_key`, `as_of`, `symbol`),
	CONSTRAINT "spot_fifo_unmatched_integer" CHECK("spot_fifo"."unmatched" is null or typeof("spot_fifo"."unmatched") = 'integer'),
	CONSTRAINT "spot_fifo_external_fees_integer" CHECK("spot_fifo"."external_fees" is null or typeof("spot_fifo"."external_fees") = 'integer')
);
--> statement-breakpoint
CREATE TABLE `spot_fifo_meta` (
	`account_key` text NOT NULL,
	`as_of` text NOT NULL,
	`source_count` integer NOT NULL,
	`source_hash` text DEFAULT '' NOT NULL,
	`ignored_bases` text NOT NULL,
	`payment_assets` text NOT NULL,
	PRIMARY KEY(`account_key`, `as_of`),
	CONSTRAINT "spot_fifo_meta_source_count_integer" CHECK("spot_fifo_meta"."source_count" is null or typeof("spot_fifo_meta"."source_count") = 'integer'),
	CONSTRAINT "spot_fifo_meta_ignored_bases_json" CHECK("spot_fifo_meta"."ignored_bases" is null or (typeof("spot_fifo_meta"."ignored_bases") = 'text' and json_valid("spot_fifo_meta"."ignored_bases"))),
	CONSTRAINT "spot_fifo_meta_payment_assets_json" CHECK("spot_fifo_meta"."payment_assets" is null or (typeof("spot_fifo_meta"."payment_assets") = 'text' and json_valid("spot_fifo_meta"."payment_assets")))
);
--> statement-breakpoint
CREATE TABLE `statement_balances` (
	`provider` text NOT NULL,
	`account` text NOT NULL,
	`currency` text(3) NOT NULL,
	`amount` text NOT NULL,
	`as_of` text NOT NULL,
	`created_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	PRIMARY KEY(`provider`, `account`, `currency`),
	CONSTRAINT "statement_balances_provider" CHECK("statement_balances"."provider" in ('wise', 'maribank', 'gotyme')),
	CONSTRAINT "statement_balances_currency_length" CHECK("statement_balances"."currency" is null or length("statement_balances"."currency") <= 3),
	CONSTRAINT "statement_balances_amount_decimal" CHECK("statement_balances"."amount" is null or (typeof("statement_balances"."amount") = 'text' and length("statement_balances"."amount") > 0 and "statement_balances"."amount" <> '-' and "statement_balances"."amount" not glob '*[^0-9.-]*'
    and "statement_balances"."amount" not glob '*.*.*' and substr("statement_balances"."amount", 2) not glob '*[^0-9.]*' and "statement_balances"."amount" not glob '.*'
    and "statement_balances"."amount" not glob '-.*' and "statement_balances"."amount" not glob '*.' and "statement_balances"."amount" not glob '0[0-9]*' and "statement_balances"."amount" not glob '-0[0-9]*' and instr("statement_balances"."amount", '.') > 0 and length("statement_balances"."amount") - instr("statement_balances"."amount", '.') = 2 and instr("statement_balances"."amount", '.') - 1 - (substr("statement_balances"."amount", 1, 1) = '-') <= 12)),
	CONSTRAINT "statement_balances_as_of_iso_date" CHECK("statement_balances"."as_of" is null or (typeof("statement_balances"."as_of") = 'text' and length("statement_balances"."as_of") = 10
      and substr("statement_balances"."as_of", 5, 1) = '-' and substr("statement_balances"."as_of", 8, 1) = '-'
      and length("statement_balances"."as_of") - length(replace("statement_balances"."as_of", '-', '')) = 2
      and "statement_balances"."as_of" not glob '*[^0-9-]*' and date("statement_balances"."as_of", '+0 days') is "statement_balances"."as_of")),
	CONSTRAINT "statement_balances_created_at_timestamp" CHECK("statement_balances"."created_at" is null or typeof("statement_balances"."created_at") = 'integer'),
	CONSTRAINT "statement_balances_updated_at_timestamp" CHECK("statement_balances"."updated_at" is null or typeof("statement_balances"."updated_at") = 'integer')
);
