-- Stage 3 (F18): one JSON document per map version; floors and zones become a
-- derived, per-version index of that document. No map data existed before
-- this stage (there was no editor), so the old rows are cleared first.
DELETE FROM "zones";
DELETE FROM "floors";
DELETE FROM "map_versions";

-- AlterEnum
ALTER TYPE "zone_type" ADD VALUE 'stairs';

-- AlterTable
ALTER TABLE "floors" ADD COLUMN     "key" TEXT NOT NULL,
ADD COLUMN     "level" INTEGER NOT NULL,
ADD COLUMN     "map_version_id" UUID NOT NULL;

-- AlterTable
ALTER TABLE "map_versions" ADD COLUMN     "doc" JSONB NOT NULL DEFAULT '{"floors": []}',
ADD COLUMN     "note" TEXT,
ADD COLUMN     "number" INTEGER NOT NULL,
ADD COLUMN     "published_by" TEXT,
ADD COLUMN     "revision" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "zones" ADD COLUMN     "key" TEXT NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "floors_map_version_id_key_key" ON "floors"("map_version_id", "key");

-- CreateIndex
CREATE UNIQUE INDEX "map_versions_number_key" ON "map_versions"("number");

-- CreateIndex
CREATE INDEX "zones_store_id_idx" ON "zones"("store_id");

-- CreateIndex
CREATE UNIQUE INDEX "zones_map_version_id_key_key" ON "zones"("map_version_id", "key");

-- AddForeignKey
ALTER TABLE "floors" ADD CONSTRAINT "floors_map_version_id_fkey" FOREIGN KEY ("map_version_id") REFERENCES "map_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- At most one draft and one published version at a time.
CREATE UNIQUE INDEX "map_versions_one_draft" ON "map_versions" ((true)) WHERE "status" = 'draft';
CREATE UNIQUE INDEX "map_versions_one_published" ON "map_versions" ((true)) WHERE "status" = 'published';
ALTER TABLE "map_versions" ADD CONSTRAINT "map_versions_number_positive" CHECK ("number" > 0);

-- Floors were readable by everyone; now, like zones, only the published version
-- is public (a floor added in a draft must not appear on the site).
DROP POLICY floors_read ON floors;
CREATE POLICY floors_read ON floors FOR SELECT
  USING (
    app_is_staff()
    OR EXISTS (SELECT 1 FROM map_versions mv WHERE mv.id = map_version_id AND mv.status = 'published')
  );
