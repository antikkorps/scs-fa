-- Story 12.16j: the shop's booking page (Cal.com). Null until the shop sets it:
-- no « Parlons-en » link shows meanwhile.
ALTER TABLE "shop_identity" ADD COLUMN "booking_url" varchar(500);
