-- CreateEnum
CREATE TYPE "staff_role" AS ENUM ('superadmin', 'content_manager', 'tenant', 'analyst');

-- CreateEnum
CREATE TYPE "content_mode" AS ENUM ('store', 'mall', 'both');

-- CreateEnum
CREATE TYPE "publish_status" AS ENUM ('draft', 'published', 'hidden');

-- CreateEnum
CREATE TYPE "map_version_status" AS ENUM ('draft', 'published', 'archived');

-- CreateEnum
CREATE TYPE "zone_type" AS ENUM ('store', 'empty', 'service', 'entrance', 'lift', 'escalator', 'qr', 'parking');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "email_verified" BOOLEAN NOT NULL DEFAULT false,
    "image" TEXT,
    "role" "staff_role" NOT NULL DEFAULT 'tenant',
    "authz_version" INTEGER NOT NULL DEFAULT 1,
    "invited_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stores" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "name" JSONB NOT NULL,
    "description" JSONB,
    "logo_url" TEXT,
    "phone" TEXT,
    "telegram" TEXT,
    "opening_hours" JSONB,
    "status" "publish_status" NOT NULL DEFAULT 'draft',
    "completeness" INTEGER NOT NULL DEFAULT 0,
    "search_text" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_members" (
    "user_id" TEXT NOT NULL,
    "store_id" UUID NOT NULL,
    "is_content_owner" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "store_members_pkey" PRIMARY KEY ("user_id","store_id")
);

-- CreateTable
CREATE TABLE "store_permissions" (
    "store_id" UUID NOT NULL,
    "content_mode" "content_mode" NOT NULL DEFAULT 'both',
    "can_edit_info" BOOLEAN NOT NULL DEFAULT true,
    "can_edit_catalog" BOOLEAN NOT NULL DEFAULT true,
    "can_promote" BOOLEAN NOT NULL DEFAULT true,
    "can_promo_code" BOOLEAN NOT NULL DEFAULT false,
    "can_view_analytics" BOOLEAN NOT NULL DEFAULT false,
    "can_view_sales" BOOLEAN NOT NULL DEFAULT false,
    "can_manage_payments" BOOLEAN NOT NULL DEFAULT false,
    "can_export_customers" BOOLEAN NOT NULL DEFAULT false,
    "pickup_enabled" BOOLEAN NOT NULL DEFAULT true,
    "delivery_enabled" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "store_permissions_pkey" PRIMARY KEY ("store_id")
);

-- CreateTable
CREATE TABLE "categories" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "name" JSONB NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_categories" (
    "store_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,

    CONSTRAINT "store_categories_pkey" PRIMARY KEY ("store_id","category_id")
);

-- CreateTable
CREATE TABLE "floors" (
    "id" UUID NOT NULL,
    "name" JSONB NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "plan_image_url" TEXT,
    "width" INTEGER,
    "height" INTEGER,

    CONSTRAINT "floors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "map_versions" (
    "id" UUID NOT NULL,
    "status" "map_version_status" NOT NULL DEFAULT 'draft',
    "author_id" TEXT,
    "published_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "map_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "zones" (
    "id" UUID NOT NULL,
    "map_version_id" UUID NOT NULL,
    "floor_id" UUID NOT NULL,
    "type" "zone_type" NOT NULL,
    "polygon" JSONB NOT NULL,
    "store_id" UUID,
    "label" JSONB,

    CONSTRAINT "zones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "promotions" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "title" JSONB NOT NULL,
    "terms" JSONB,
    "banner_url" TEXT,
    "starts_at" TIMESTAMP(3) NOT NULL,
    "ends_at" TIMESTAMP(3) NOT NULL,
    "status" "publish_status" NOT NULL DEFAULT 'draft',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "promotions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_log" (
    "id" BIGSERIAL NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actor_id" TEXT,
    "actor_kind" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entity_id" TEXT,
    "store_id" UUID,
    "before" JSONB,
    "after" JSONB,
    "ip" TEXT,
    "prev_hash" TEXT,
    "hash" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "stores_slug_key" ON "stores"("slug");

-- CreateIndex
CREATE INDEX "store_members_store_id_idx" ON "store_members"("store_id");

-- CreateIndex
CREATE UNIQUE INDEX "categories_slug_key" ON "categories"("slug");

-- CreateIndex
CREATE INDEX "zones_map_version_id_floor_id_idx" ON "zones"("map_version_id", "floor_id");

-- CreateIndex
CREATE INDEX "promotions_store_id_idx" ON "promotions"("store_id");

-- CreateIndex
CREATE INDEX "audit_log_store_id_idx" ON "audit_log"("store_id");

-- AddForeignKey
ALTER TABLE "store_members" ADD CONSTRAINT "store_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_members" ADD CONSTRAINT "store_members_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_permissions" ADD CONSTRAINT "store_permissions_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_categories" ADD CONSTRAINT "store_categories_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_categories" ADD CONSTRAINT "store_categories_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "zones" ADD CONSTRAINT "zones_map_version_id_fkey" FOREIGN KEY ("map_version_id") REFERENCES "map_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "zones" ADD CONSTRAINT "zones_floor_id_fkey" FOREIGN KEY ("floor_id") REFERENCES "floors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "zones" ADD CONSTRAINT "zones_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;
