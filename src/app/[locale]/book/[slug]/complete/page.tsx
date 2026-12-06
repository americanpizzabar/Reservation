import { CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";
import type { Metadata } from "next";
import { after } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AutoRefresh } from "@/components/booking/auto-refresh";
import { buttonVariants } from "@/components/ui/button";
import type { Booking } from "@/db/schema";
import { Link } from "@/i18n/navigation";
import { finalizeStripePayment, type PaymentState } from "@/lib/booking/payment";
import { runPostConfirmation } from "@/lib/booking/post-confirm";
import { CONFLICT_CANCELLATION_REASON, getBookingById } from "@/lib/booking/service";
import { formatDate } from "@/lib/dates";
import { isEmailEnabled } from "@/lib/env";
import { safeEqual } from "@/lib/ids";
import { formatJPY } from "@/lib/money";
import { getPropertyById } from "@/lib/properties";

export const metadata: Metadata = { robots: { index: false, follow: false } };

const str = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

async function resolveState(booking: Booking, paymentIntentId?: string): Promise<{ state: PaymentState; booking: Booking }> {
  if (booking.status === "confirmed") return { state: "confirmed", booking };
  if (booking.status === "cancelled") {
    return { state: booking.cancellationReason === CONFLICT_CANCELLATION_REASON ? "conflict" : "cancelled", booking };
  }
  if (booking.paymentMethod !== "stripe") {
    return { state: booking.status === "expired" ? "expired" : "requires_payment", booking };
  }
  try {
    const result = await finalizeStripePayment(booking.id, paymentIntentId);
    if (!result) return { state: "requires_payment", booking };
    if (result.newlyConfirmed) after(() => runPostConfirmation(booking.id));
    return { state: result.state, booking: result.booking };
  } catch (error) {
    console.error("[complete] finalize failed", error);
    return { state: "processing", booking };
  }
}

export default async function CompletePage({ params, searchParams }: PageProps<"/[locale]/book/[slug]/complete">) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const t = await getTranslations();
  const bookingId = str(sp.booking);
  const token = str(sp.t);

  const found = bookingId ? await getBookingById(bookingId) : null;
  if (!found || !token || !safeEqual(found.accessToken, token)) {
    return (
      <Shell>
        <CircleAlert className="h-10 w-10 text-danger" strokeWidth={1.2} />
        <h1 className="display mt-8 text-3xl md:text-4xl">{t("booking.failedTitle")}</h1>
        <p className="mt-6 text-sm leading-7 text-mist">{t("portal.invalidLink")}</p>
        <Link href={`/villas/${slug}`} className={buttonVariants({ variant: "outline", className: "mt-10" })}>
          {t("common.back")}
        </Link>
      </Shell>
    );
  }

  const { state, booking } = await resolveState(found, str(sp.payment_intent));
  const property = await getPropertyById(booking.propertyId);
  const portalHref = `/stays/${booking.bookingCode}?t=${encodeURIComponent(booking.accessToken)}`;

  if (state === "confirmed") {
    return (
      <Shell>
        <CircleCheck className="h-10 w-10 text-amber" strokeWidth={1.2} />
        <p className="eyebrow mt-8">{property?.name}</p>
        <h1 className="display mt-4 text-3xl md:text-5xl">{t("booking.completeTitle")}</h1>
        <p className="mt-6 text-sm leading-7 text-mist">
          {isEmailEnabled() ? t("booking.completeLead", { email: booking.guestEmail }) : t("booking.completeLeadNoEmail")}
        </p>
        <dl className="mt-10 grid gap-6 border-y border-line py-8 text-left sm:grid-cols-2">
          <div>
            <dt className="text-[0.65rem] uppercase tracking-[0.22em] text-fog">{t("booking.bookingCode")}</dt>
            <dd className="mt-2 font-caps text-2xl tracking-[0.18em] text-paper">{booking.bookingCode}</dd>
          </div>
          <div>
            <dt className="text-[0.65rem] uppercase tracking-[0.22em] text-fog">{t("common.total")}</dt>
            <dd className="price mt-2 text-2xl text-paper">{formatJPY(booking.grandTotal, locale)}</dd>
          </div>
          <div>
            <dt className="text-[0.65rem] uppercase tracking-[0.22em] text-fog">{t("common.checkIn")}</dt>
            <dd className="mt-2 text-paper">
              {formatDate(booking.checkIn, locale, { month: "long", day: "numeric", weekday: "short", year: "numeric" })}
              {property ? <span className="ml-2 text-xs text-fog">{property.checkInTime}〜</span> : null}
            </dd>
          </div>
          <div>
            <dt className="text-[0.65rem] uppercase tracking-[0.22em] text-fog">{t("common.checkOut")}</dt>
            <dd className="mt-2 text-paper">
              {formatDate(booking.checkOut, locale, { month: "long", day: "numeric", weekday: "short", year: "numeric" })}
              {property ? <span className="ml-2 text-xs text-fog">〜{property.checkOutTime}</span> : null}
            </dd>
          </div>
        </dl>
        <Link href={portalHref} className={buttonVariants({ size: "lg", className: "mt-10 w-full sm:w-auto" })}>
          {t("booking.openPortal")}
        </Link>
        <p className="mt-6 text-xs leading-6 text-fog">{t("booking.portalNote")}</p>
      </Shell>
    );
  }

  if (state === "processing") {
    return (
      <Shell>
        <AutoRefresh />
        <LoaderCircle className="h-10 w-10 animate-spin text-amber" strokeWidth={1.2} />
        <h1 className="display mt-8 text-3xl md:text-4xl">{t("booking.processingTitle")}</h1>
        <p className="mt-6 text-sm leading-7 text-mist">{t("booking.processingLead")}</p>
        <p className="mt-8 text-xs text-fog">
          {t("booking.bookingCode")}: <span className="tabular-nums text-paper">{booking.bookingCode}</span>
        </p>
      </Shell>
    );
  }

  const conflict = state === "conflict";
  return (
    <Shell>
      <CircleAlert className="h-10 w-10 text-danger" strokeWidth={1.2} />
      <h1 className="display mt-8 text-3xl md:text-4xl">{t(conflict ? "booking.conflictTitle" : "booking.failedTitle")}</h1>
      <p className="mt-6 text-sm leading-7 text-mist">{t(conflict ? "booking.conflictLead" : "booking.failedLead")}</p>
      <Link
        href={`/book/${slug}?checkIn=${booking.checkIn}&checkOut=${booking.checkOut}&adults=${booking.adults}&children=${booking.children}`}
        className={buttonVariants({ variant: conflict ? "outline" : "primary", className: "mt-10" })}
      >
        {conflict ? t("booking.chooseOtherDates") : t("booking.restart")}
      </Link>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-[80svh] max-w-2xl flex-col items-center px-5 pb-24 pt-36 text-center md:pt-44">{children}</div>
  );
}
