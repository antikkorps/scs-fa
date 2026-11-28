-- A cart may already hold two lines of one article (two clicks racing): fold
-- them into the oldest line, quantities added, before the index forbids it.
-- Locked so a cart add cannot slip in between the fold and the delete.
LOCK TABLE "cart_items" IN SHARE ROW EXCLUSIVE MODE;
--> statement-breakpoint
WITH ranked AS (
	SELECT "id", "user_id", "variant_id",
		row_number() OVER (PARTITION BY "user_id", "variant_id" ORDER BY "added_at", "id") AS "rank",
		sum("qty") OVER (PARTITION BY "user_id", "variant_id") AS "total_qty"
	FROM "cart_items"
)
UPDATE "cart_items" SET "qty" = ranked."total_qty", "updated_at" = now()
FROM ranked
WHERE "cart_items"."id" = ranked."id" AND ranked."rank" = 1 AND ranked."total_qty" <> "cart_items"."qty";
--> statement-breakpoint
DELETE FROM "cart_items" WHERE "id" IN (
	SELECT "id" FROM (
		SELECT "id", row_number() OVER (PARTITION BY "user_id", "variant_id" ORDER BY "added_at", "id") AS "rank"
		FROM "cart_items"
	) ranked WHERE ranked."rank" > 1
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_cart_user_variant" ON "cart_items" USING btree ("user_id","variant_id");
