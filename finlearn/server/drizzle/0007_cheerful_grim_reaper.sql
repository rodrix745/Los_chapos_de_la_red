CREATE TABLE "budget_ai_explanations" (
	"id" serial PRIMARY KEY NOT NULL,
	"budget_id" integer NOT NULL,
	"source" text NOT NULL,
	"fallback_used" boolean DEFAULT false NOT NULL,
	"summary" text NOT NULL,
	"recommendations_json" jsonb NOT NULL,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "budget_ai_explanations_budget_id_unique" UNIQUE("budget_id")
);
--> statement-breakpoint
ALTER TABLE "budget_ai_explanations" ADD CONSTRAINT "budget_ai_explanations_budget_id_budgets_id_fk" FOREIGN KEY ("budget_id") REFERENCES "public"."budgets"("id") ON DELETE cascade ON UPDATE no action;