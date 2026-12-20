import { Suspense } from "react";
import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { InvitePage } from "@/components/staff/invite-page";
import { isLocale } from "@/lib/routing";

// The secret token is in the URL: never send it on as a Referer, never index the page.
export const metadata: Metadata = { referrer: "no-referrer", robots: { index: false, follow: false } };

// The token is only known at request time, so the whole page streams inside Suspense.
export default function AdminInvite(props: PageProps<"/[locale]/admin/invite/[token]">) {
  return (
    <Suspense fallback={null}>
      <Page {...props} />
    </Suspense>
  );
}

async function Page({ params }: PageProps<"/[locale]/admin/invite/[token]">) {
  const { locale, token } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return <InvitePage locale={locale} token={token} />;
}
