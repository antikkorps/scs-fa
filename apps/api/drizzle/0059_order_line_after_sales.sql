-- After-sales provision on each sold line (Fred, 2026-11-29). The sales frozen
-- before it keep 0: their margin, and what was paid on it, stay as they were.
ALTER TABLE "order_line_costs" ADD COLUMN "after_sales_ht" numeric(10, 2) DEFAULT '0' NOT NULL;
