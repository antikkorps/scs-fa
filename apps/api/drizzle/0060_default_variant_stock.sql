-- Story 12.16s: a product's stock lives in its variants, which the cart buys and
-- the sales decrement. The product's own stock_qty becomes their sum, kept by
-- the database so that no write path (form, import, sale, cancellation) can
-- leave it behind.

-- 1. Every product gets a variant to buy: a « Standard » one holding its stock.
--    Gun Art works sell prints, not variants.
INSERT INTO "product_variants" ("product_id", "sku_variant", "finition", "stock_qty", "price_delta_ht")
SELECT "p"."id", "p"."sku" || '-STD', 'Standard', coalesce("p"."stock_qty", 0), 0
FROM "products" "p"
WHERE NOT EXISTS (SELECT 1 FROM "product_variants" "v" WHERE "v"."product_id" = "p"."id")
  AND NOT EXISTS (SELECT 1 FROM "artworks" "a" WHERE "a"."product_id" = "p"."id");
--> statement-breakpoint

-- 2. A product with a single variant: the quantity the admin typed went to the
--    product (the form's « Stock » field), and the variant was left behind — the
--    « Rupture » Fred saw. The shop is not open yet, so no sale moved it since.
--    A collection piece is left alone: its variant is the one sales move.
UPDATE "product_variants" "v"
SET "stock_qty" = coalesce("p"."stock_qty", 0), "updated_at" = now()
FROM "products" "p"
WHERE "v"."product_id" = "p"."id"
  AND (SELECT count(*) FROM "product_variants" "o" WHERE "o"."product_id" = "p"."id") = 1
  AND NOT EXISTS (SELECT 1 FROM "ancient_weapons" "w" WHERE "w"."product_id" = "p"."id")
  AND "v"."stock_qty" IS DISTINCT FROM "p"."stock_qty";
--> statement-breakpoint

-- 3. From now on, the product's stock is the sum of its variants'. The product's
--    updated_at is left alone: the import reads it as « edited by a human ».
CREATE OR REPLACE FUNCTION "product_stock_from_variants"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  "target" uuid := coalesce(NEW."product_id", OLD."product_id");
BEGIN
  UPDATE "products"
  SET "stock_qty" = (
    SELECT coalesce(sum(coalesce("stock_qty", 0)), 0)::integer
    FROM "product_variants"
    WHERE "product_id" = "target"
  )
  WHERE "id" = "target";
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "product_variants_stock_sum"
AFTER INSERT OR DELETE OR UPDATE OF "stock_qty", "product_id" ON "product_variants"
FOR EACH ROW EXECUTE FUNCTION "product_stock_from_variants"();
--> statement-breakpoint

-- 4. And it is so already, for every product that has variants.
UPDATE "products" "p"
SET "stock_qty" = "s"."total"
FROM (
  SELECT "product_id", coalesce(sum(coalesce("stock_qty", 0)), 0)::integer AS "total"
  FROM "product_variants"
  GROUP BY "product_id"
) "s"
WHERE "s"."product_id" = "p"."id" AND "p"."stock_qty" IS DISTINCT FROM "s"."total";
