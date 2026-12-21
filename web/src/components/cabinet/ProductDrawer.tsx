// Side panel for a new or existing product, opened by ?new=1 or ?edit=<id>
// on the products page, so the grid stays visible behind it and the URL can be
// shared or reloaded.
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { pickText } from "@/lib/catalog";
import { MAX_IMAGES_PER_PRODUCT, qualityOf } from "@/lib/images";
import type { Locale } from "@/lib/routing";
import * as products from "@/server/products";
import type { TenantActor } from "@/server/tenant";
import { DrawerPanel } from "./DrawerPanel";
import { ProductDeleteButton } from "./ProductDeleteButton";
import { ProductForm, type ProductFormValues } from "./ProductForm";
import { ProductPhotos } from "./ProductPhotos";

const EMPTY: ProductFormValues = { name: {}, description: {}, price: "", salePrice: "", mxik: "", packageCode: "", vatPercent: "", categoryId: "", inStock: true, status: "draft" };

export async function ProductDrawer({
  locale,
  actor,
  canEdit,
  id,
  created,
  blocked,
  closeHref,
}: {
  locale: Locale;
  actor: TenantActor;
  canEdit: boolean;
  id?: string;
  created: boolean;
  blocked?: boolean;
  closeHref: string;
}) {
  const t = await getTranslations("products");
  const [product, categories] = await Promise.all([
    id ? products.getProduct(actor, id) : Promise.resolve(null),
    products.listCategoryOptions(actor),
  ]);
  if (id && !product) notFound();

  const initial: ProductFormValues = product
    ? {
        name: product.name,
        description: product.description,
        price: String(product.priceUzs),
        salePrice: product.salePriceUzs ? String(product.salePriceUzs) : "",
        mxik: product.mxik ?? "",
        packageCode: product.packageCode ?? "",
        vatPercent: product.vatPercent === null ? "" : String(product.vatPercent),
        categoryId: product.categoryId ?? "",
        inStock: product.inStock,
        trackStock: product.trackStock,
        // A product waiting for review was asked to go live: keep that choice in the form.
        status: product.status === "pending" ? "published" : product.status,
      }
    : EMPTY;

  return (
    <DrawerPanel closeHref={closeHref} title={product ? pickText(product.name, locale) || t("editTitle") : t("newTitle")} closeLabel={t("close")}>
      <div className="grid gap-5">
        {blocked && (
          <p role="alert" className="rounded-xl bg-coral/10 px-4 py-3 text-sm font-semibold text-coral-ink" data-product-delete-blocked>
            {t("errors.hasStock")}
          </p>
        )}
        {product ? (
          <ProductPhotos
            productId={product.id}
            canEdit={canEdit}
            max={MAX_IMAGES_PER_PRODUCT}
            images={product.images.map((i) => ({ id: i.id, widths: i.widths, width: i.width, height: i.height, quality: qualityOf(i.width, i.height) }))}
          />
        ) : (
          <p className="rounded-[10px] border border-dashed border-line-strong bg-subtle p-4 text-sm text-ink-2">{t("photos.saveFirst")}</p>
        )}
        <ProductForm
          key={product?.id ?? "new"}
          id={product?.id}
          locale={locale}
          initial={initial}
          categories={categories.map((c) => ({ id: c.id, name: pickText(c.name, locale) }))}
          canEdit={canEdit}
          created={created}
          review={product ? { status: product.status, note: product.reviewNote, required: actor.requiresReview } : { status: "draft", note: null, required: actor.requiresReview }}
        />
        {product && canEdit && <ProductDeleteButton id={product.id} locale={locale} />}
      </div>
    </DrawerPanel>
  );
}
