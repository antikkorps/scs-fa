CREATE TABLE "order_line_costs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"variant_id" uuid,
	"print_id" uuid,
	"label" varchar(255) NOT NULL,
	"qty" integer NOT NULL,
	"sale_ht" numeric(10, 2) NOT NULL,
	"cost_ht" numeric(10, 2),
	"charges_ht" numeric(10, 2) NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "order_line_costs" ADD CONSTRAINT "order_line_costs_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_order_line_costs_order" ON "order_line_costs" USING btree ("order_id");