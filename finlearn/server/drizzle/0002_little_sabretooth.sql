CREATE TABLE "budget_fixed_expenses" (
	"id" serial PRIMARY KEY NOT NULL,
	"budget_id" integer NOT NULL,
	"category_id" integer NOT NULL,
	"name" text NOT NULL,
	"amount_cop" double precision NOT NULL
);
--> statement-breakpoint
CREATE TABLE "budgets" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"month" text NOT NULL,
	"monthly_income_cop" double precision NOT NULL,
	"distribution_rule_id" integer NOT NULL,
	"savings_goal_cop" double precision,
	"total_fixed_expenses_cop" double precision NOT NULL,
	"has_deficit" boolean NOT NULL,
	"deficit_alerts_json" jsonb NOT NULL,
	"breakdown_json" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "distribution_rules" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"needs_pct" integer NOT NULL,
	"wants_pct" integer NOT NULL,
	"savings_pct" integer NOT NULL,
	"status" text DEFAULT 'PUBLISHED' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "expense_categories" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"bucket" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "budget_fixed_expenses" ADD CONSTRAINT "budget_fixed_expenses_budget_id_budgets_id_fk" FOREIGN KEY ("budget_id") REFERENCES "public"."budgets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_fixed_expenses" ADD CONSTRAINT "budget_fixed_expenses_category_id_expense_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."expense_categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_distribution_rule_id_distribution_rules_id_fk" FOREIGN KEY ("distribution_rule_id") REFERENCES "public"."distribution_rules"("id") ON DELETE no action ON UPDATE no action;