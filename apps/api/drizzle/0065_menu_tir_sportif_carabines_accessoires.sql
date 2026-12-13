-- Fred, 2026-12-13: under Tir sportif, the carabines and the shooter's
-- accessories (cleaning, safety & transport), as under Chasse. The menu is
-- Fred's, edited from the back-office: every step only adds what is missing,
-- and does nothing where he has moved or renamed the branch.

-- The live menu already has an empty "Tir sportif › Accessoires".
UPDATE "menu_entries" AS accessories
SET "label" = 'Accessoires du tireur', "updated_at" = now()
FROM "menu_entries" AS sport
WHERE accessories."parent_id" = sport."id"
  AND sport."parent_id" IS NULL AND sport."slug" = 'tir-sportif'
  AND accessories."slug" = 'accessoires' AND accessories."label" = 'Accessoires';
--> statement-breakpoint
INSERT INTO "menu_entries" ("parent_id", "slug", "label", "position", "category_id", "subcategory_id")
SELECT accessories."id", wanted.slug, wanted.label, wanted.position, category."id", subcategory."id"
FROM "menu_entries" AS sport
JOIN "menu_entries" AS accessories ON accessories."parent_id" = sport."id" AND accessories."slug" = 'accessoires'
CROSS JOIN (VALUES
  ('nettoyage', 'Nettoyage', 1),
  ('securite-transport', 'Sécurité & transport', 2)
) AS wanted (slug, label, position)
JOIN "product_categories" AS category ON category."slug" = 'accessoire-tireur'
JOIN "product_subcategories" AS subcategory ON subcategory."category_id" = category."id" AND subcategory."slug" = wanted.slug
WHERE sport."parent_id" IS NULL AND sport."slug" = 'tir-sportif'
ON CONFLICT ON CONSTRAINT "uq_menu_entries_parent_slug" DO NOTHING;
--> statement-breakpoint
WITH long_guns AS (
  SELECT entry."id"
  FROM "menu_entries" AS sport
  JOIN "menu_entries" AS entry ON entry."parent_id" = sport."id" AND entry."slug" = 'armes-longues'
  WHERE sport."parent_id" IS NULL AND sport."slug" = 'tir-sportif'
), added AS (
  INSERT INTO "menu_entries" ("parent_id", "slug", "label", "position", "category_id", "subcategory_id")
  SELECT long_guns."id", 'carabines', 'Carabines',
    coalesce((SELECT max("position") FROM "menu_entries" WHERE "parent_id" = long_guns."id"), 0) + 1,
    category."id", subcategory."id"
  FROM long_guns
  JOIN "product_categories" AS category ON category."slug" = 'arme-longue'
  JOIN "product_subcategories" AS subcategory ON subcategory."category_id" = category."id" AND subcategory."slug" = 'carabines'
  ON CONFLICT ON CONSTRAINT "uq_menu_entries_parent_slug" DO NOTHING
  RETURNING "id"
)
INSERT INTO "menu_entry_tags" ("entry_id", "tag_id")
SELECT added."id", tag."id" FROM added JOIN "tags" AS tag ON tag."slug" = 'tir-sportif';
