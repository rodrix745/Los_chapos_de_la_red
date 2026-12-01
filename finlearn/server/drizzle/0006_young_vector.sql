CREATE TABLE "simulation_decisions" (
	"id" serial PRIMARY KEY NOT NULL,
	"simulation_id" integer NOT NULL,
	"day" integer NOT NULL,
	"decision_id" integer NOT NULL,
	"decision_label" text NOT NULL,
	"consequence_text" text NOT NULL,
	"balance_delta_cop" double precision NOT NULL,
	"savings_delta_cop" double precision NOT NULL,
	"debt_delta_cop" double precision NOT NULL,
	"wellbeing_delta" integer NOT NULL,
	"balance_after_cop" double precision NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "simulation_scenarios" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"difficulty" text DEFAULT 'BEGINNER' NOT NULL,
	"initial_balance_cop" double precision NOT NULL,
	"monthly_income_cop" double precision NOT NULL,
	"fixed_expenses_cop" double precision DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'PUBLISHED' NOT NULL,
	"days_config_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "simulations" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"scenario_id" integer NOT NULL,
	"status" text DEFAULT 'IN_PROGRESS' NOT NULL,
	"current_day" integer DEFAULT 1 NOT NULL,
	"balance_cop" double precision NOT NULL,
	"savings_cop" double precision DEFAULT 0 NOT NULL,
	"debt_cop" double precision DEFAULT 0 NOT NULL,
	"wellbeing_score" integer DEFAULT 75 NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "simulation_decisions" ADD CONSTRAINT "simulation_decisions_simulation_id_simulations_id_fk" FOREIGN KEY ("simulation_id") REFERENCES "public"."simulations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "simulations" ADD CONSTRAINT "simulations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "simulations" ADD CONSTRAINT "simulations_scenario_id_simulation_scenarios_id_fk" FOREIGN KEY ("scenario_id") REFERENCES "public"."simulation_scenarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "simulation_decisions_sim_day_idx" ON "simulation_decisions" USING btree ("simulation_id","day");