import { CircleAlert, LoaderCircle } from "lucide-react";
import type { Metadata } from "next";
import { after } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AutoRefresh } from "@/components/booking/auto-refresh";
import { Emblem } from "@/components/site/brand";
import { buttonVariants } from "@/components/ui/button";
import type { Booking } from "@/db/schema";
import { Link } from "@/i18n/navigation";
import { finalizePayment, type PaymentState } from "@/lib/booking/payment";
import { needsPostConfirmation, runPostConfirmation } from "@/lib/booking/post-confirm";
import { getBookingById } from "@/lib/booking/service";
import { formatDate } from "@/lib/dates";
import { isEmailEnabled } from "@/lib/env";
import { safeEqual } from "@/lib/ids";
import { formatJPY } from "@/lib/money";
import { getPropertyById } from "@/lib/properties";
import { bookingTimes } from "@/lib/stay-times";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

const str = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

type Resolved = {
  state: PaymentState;
  booking: Booking;
  /** 支払いは済み、予約システム（Beds24）への登録を待っている */
  registering: boolean;
};

async function resolveState(booking: Booking, paymentIntentId?: string): Promise<Resolved> {
  try {
    const result = await finalizePayment(booking.id, { paymentIntentId });
    if (!result) return { state: "requires_payment", booking, registering: false };
    if (needsPostConfirmation(result)) after(() => runPostConfirmation(booking.id));
    return { state: result.state, booking: result.booking, registering: Boolean(result.resumable) };
  } catch (error) {
    console.error("[complete] finalize failed", error);
    return { state: "processing", booking, registering: false };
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
        <CircleAlert className="h-10 w-10 text-alert" strokeWidth={1.3} aria-hidden />
        <h1 className="h-section mt-7">{t("booking.failedTitle")}</h1>
        <p className="lead mt-5">{t("portal.invalidLink")}</p>
        <Link href="/" className={buttonVariants({ variant: "outline", className: "mt-10" })}>
          {t("common.home")}
        </Link>
      </Shell>
    );
  }

  const { state, booking, registering } = await resolveState(found, str(sp.payment_intent));
  const property = await getPropertyById(booking.propertyId);
  const times = property ? bookingTimes(booking, property) : null;
  const portalHref = `/stays/${booking.bookingCode}?t=${encodeURIComponent(booking.accessToken)}`;

  if (state === "confirmed") {
    const day = (d: string) => formatDate(d, locale, { month: "long", day: "numeric", weekday: "short", year: "numeric" });
    return (
      <Shell>
        <Emblem className="h-20 w-20 text-gold" strokeWidth={2} />
        <h1 className="h-display mt-9">{t("booking.completeTitle")}</h1>
        <p className="lead mt-6">
          {isEmailEnabled() ? t("booking.completeLead", { email: booking.guestEmail }) : t("booking.completeLeadNoEmail")}
        </p>
        <dl className="mt-12 grid w-full border-t border-rule text-left sm:grid-cols-2 sm:gap-x-8">
          {(
            [
              [t("booking.bookingCode"), booking.bookingCode, null],
              [t("common.totalTaxIncluded"), formatJPY(booking.grandTotal, locale), null],
              [t("common.checkIn"), day(booking.checkIn), times ? t("guide.from", { time: times.checkIn }) : null],
              [t("common.checkOut"), day(booking.checkOut), times ? t("guide.until", { time: times.checkOut }) : null],
            ] as const
          ).map(([label, value, note]) => (
            <div key={label} className="border-b border-rule py-5">
              <dt className="label">{label}</dt>
              <dd className="mt-1 text-lg tabular-nums text-fg">
                {value}
                {note ? <span className="ml-3 text-[0.95rem] text-soft">{note}</span> : null}
              </dd>
            </div>
          ))}
        </dl>
        <Link href={portalHref} className={buttonVariants({ size: "lg", className: "mt-11 w-full sm:w-auto" })}>
          {t("booking.openPortal")}
        </Link>
        <p className="label mt-6 max-w-[34em]">{t("booking.portalNote")}</p>
      </Shell>
    );
  }

  if (state === "processing") {
    return (
      <Shell>
        <AutoRefresh minutes={registering ? 40 : 0.5} />
        <LoaderCircle className="h-10 w-10 animate-spin text-accent" strokeWidth={1.3} aria-hidden />
        <h1 className="h-section mt-7">{t(registering ? "booking.registeringTitle" : "booking.processingTitle")}</h1>
        <p className="lead mt-5">{t(registering ? "booking.registeringLead" : "booking.processingLead")}</p>
        {registering && isEmailEnabled() ? <p className="lead mt-3">{t("booking.registeringEmail", { email: booking.guestEmail })}</p> : null}
        <p className="label mt-8">
          {t("booking.bookingCode")}: <span className="tabular-nums text-fg">{booking.bookingCode}</span>
        </p>
      </Shell>
    );
  }

  const conflict = state === "conflict";
  const notCompleted = state === "not_completed";
  // ほかの予約と重なったときは、埋まった日程を選んだ状態にせず、同じ月を開いて選び直してもらう
  const dates = conflict ? `month=${booking.checkIn.slice(0, 7)}` : `checkIn=${booking.checkIn}&checkOut=${booking.checkOut}`;
  return (
    <Shell>
      <CircleAlert className="h-10 w-10 text-alert" strokeWidth={1.3} aria-hidden />
      <h1 className="h-section mt-7">{t(conflict || notCompleted ? "booking.conflictTitle" : "booking.failedTitle")}</h1>
      <p className="lead mt-5">{t(conflict ? "booking.conflictLead" : notCompleted ? "booking.notCompletedLead" : "booking.failedLead")}</p>
      {conflict || notCompleted ? (
        <p className="lead mt-3">{t(booking.paymentStatus === "unpaid" ? "booking.notCharged" : "booking.refundedInFull")}</p>
      ) : null}
      <Link
        href={`/book/${slug}?${dates}&adults=${booking.adults}&children=${booking.children}`}
        className={buttonVariants({ variant: conflict ? "outline" : "primary", className: "mt-10" })}
      >
        {conflict ? t("booking.chooseOtherDates") : t("booking.restart")}
      </Link>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="tone-dark">
      <div className="mx-auto flex min-h-[80svh] max-w-3xl flex-col items-center px-5 pb-28 pt-40 text-center md:pt-52">{children}</div>
    </main>
  );
}
