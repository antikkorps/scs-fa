-- Story 12.16g (Franck, 2026-12-06): « Armes de collection » became « Armes
-- historiques ». The seed only inserts missing tags, so the description of the
-- existing « arme-ancienne » tag (shown on its public tag page) is updated here,
-- and only while it still holds the seeded text: a wording Fred wrote in the
-- back-office is kept.
UPDATE "tags"
SET "description" = 'Pièce historique antérieure à 1900'
WHERE "slug" = 'arme-ancienne' AND "description" = 'Pièce de collection antérieure à 1900';
