-- Store interior photos (Stage 3; PRD F51). ASSUMPTION (OPEN_QUESTIONS #82):
-- up to 6 per store, uploaded from the cabinet, reviewed by the mall like
-- product photos unless the superadmin turned review off for the store.

-- CreateEnum
CREATE TYPE "photo_status" AS ENUM ('pending', 'published', 'rejected');

-- CreateTable
CREATE TABLE "store_photos" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "store_id" UUID NOT NULL,
    "status" "photo_status" NOT NULL DEFAULT 'pending',
    "review_note" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "bytes" INTEGER NOT NULL,
    "format" TEXT NOT NULL,
    "widths" INTEGER[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_photos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "store_photos_store_id_position_idx" ON "store_photos"("store_id", "position");

-- CreateIndex
CREATE INDEX "store_photos_status_updated_at_idx" ON "store_photos"("status", "updated_at");

-- AddForeignKey
ALTER TABLE "store_photos" ADD CONSTRAINT "store_photos_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Data rules the app must not be able to break
-- ---------------------------------------------------------------------------
ALTER TABLE "store_photos" ADD CONSTRAINT "store_photos_format"
  CHECK ("format" IN ('jpeg', 'png', 'webp'));
ALTER TABLE "store_photos" ADD CONSTRAINT "store_photos_review_note_length"
  CHECK ("review_note" IS NULL OR char_length("review_note") <= 500);
ALTER TABLE "store_photos" ADD CONSTRAINT "store_photos_size_positive"
  CHECK ("width" > 0 AND "height" > 0 AND "bytes" > 0);

-- ---------------------------------------------------------------------------
-- Guards (mall staff, app.is_mall_staff, decide reviews):
--   * a store member may insert a photo only as 'pending', or as 'published'
--     when its store is not under review; never with a review note;
--   * a store member may only reorder (position); status and note are the mall's;
--   * nobody changes the store or the file facts of a photo after upload;
--   * at most 6 photos per store (the app also checks, under a lock; the number
--     must match MAX_STORE_PHOTOS in src/lib/images.ts).
-- Deleting is always allowed to the store: taking a photo off needs no review.
-- ---------------------------------------------------------------------------
CREATE FUNCTION store_photos_guard() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (
       NEW.store_id IS DISTINCT FROM OLD.store_id
       OR NEW.width IS DISTINCT FROM OLD.width OR NEW.height IS DISTINCT FROM OLD.height
       OR NEW.bytes IS DISTINCT FROM OLD.bytes OR NEW.format IS DISTINCT FROM OLD.format
       OR NEW.widths IS DISTINCT FROM OLD.widths) THEN
    RAISE EXCEPTION 'store_photos: a photo cannot move to another store or change its file' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'INSERT'
     AND (SELECT count(*) FROM store_photos WHERE store_id = NEW.store_id) >= 6 THEN
    RAISE EXCEPTION 'store_photos: at most 6 photos per store' USING ERRCODE = 'check_violation';
  END IF;
  IF app_is_staff() THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.review_note IS NOT NULL
       OR NEW.status = 'rejected'
       OR (NEW.status = 'published' AND store_requires_review(NEW.store_id)) THEN
      RAISE EXCEPTION 'store_photos: this photo needs mall review' USING ERRCODE = 'check_violation';
    END IF;
  ELSIF NEW.status IS DISTINCT FROM OLD.status OR NEW.review_note IS DISTINCT FROM OLD.review_note THEN
    RAISE EXCEPTION 'store_photos: only the mall decides a review' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER store_photos_guard
  BEFORE INSERT OR UPDATE ON store_photos
  FOR EACH ROW EXECUTE FUNCTION store_photos_guard();

-- ---------------------------------------------------------------------------
-- Row-level security (same model as products):
--   visitors: published photos of published stores;
--   mall staff: everything; store members: their own stores.
-- ---------------------------------------------------------------------------
ALTER TABLE store_photos ENABLE ROW LEVEL SECURITY;
CREATE POLICY store_photos_read ON store_photos FOR SELECT
  USING (
    app_is_staff()
    OR store_id = ANY (app_store_ids())
    OR (status = 'published' AND EXISTS (SELECT 1 FROM stores s WHERE s.id = store_id AND s.status = 'published'))
  );
CREATE POLICY store_photos_write ON store_photos FOR ALL
  USING (app_is_staff() OR store_id = ANY (app_store_ids()))
  WITH CHECK (app_is_staff() OR store_id = ANY (app_store_ids()));
