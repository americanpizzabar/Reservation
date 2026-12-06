import { CalendarPlus, Download, KeyRound, LockKeyhole, Mail, MapPin } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LICENSE_LABEL_KEYS } from "@/components/site/license";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import type { Booking, Property } from "@/db/schema";
import { Link } from "@/i18n/navigation";
import { getBookingForGuest, isPinVisible } from "@/lib/booking/service";
import { describePolicy, normalizePolicy } from "@/lib/cancellation";
import { formatDate, formatDateTime, todayInTokyo } from "@/lib/dates";
import { formatJPY } from "@/lib/money";
import { getPropertyById, localized } from "@/lib/properties";

export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

const STATUS_TONE = { confirmed: "success", pending_payment: "amber", cancelled: "danger", expired: "muted" } as const;

/** 宿泊日程の .ics（チェックイン〜チェックアウト時刻、JST→UTC） */
function icsDataUri(booking: Booking, property: Property, title: string): string {
  const utc = (date: string, time: string) => {
    const [h, m] = time.split(":").map(Number);
    const d = new Date(`${date}T00:00:00Z`);
    d.setUTCHours((h || 0) - 9, m || 0, 0, 0);
    return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  };
  const esc = (v: string) => v.replace(/[\;,]/g, (c) => `\\${c}`).replace(/\n/g, "\\n");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//LUMINA//Stay//EN",
    "BEGIN:VEVENT",
    `UID:${booking.bookingCode}@lumina-stay`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "")}`,
    `DTSTART:${utc(booking.checkIn, property.checkInTime)}`,
    `DTEND:${utc(booking.checkOut, property.checkOutTime)}`,
    `SUMMARY:${esc(title)}`,
    `LOCATION:${esc(property.address)}`,
    `DESCRIPTION:${esc(booking.bookingCode)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(lines.join("\r\n"))}`;
}

export default async function StayPortalPage({ params, searchParams }: PageProps<"/[locale]/stays/[code]">) {
  const { locale, code } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const t = await getTranslations();
  const token = typeof sp.t === "string" ? sp.t : null;
  const booking = await getBookingForGuest(code, token);
  const property = booking ? await getPropertyById(booking.propertyId) : null;

  if (!booking || !property || !token) {
    return (
      <div className="mx-auto flex min-h-[70svh] max-w-xl flex-col items-center justify-center px-5 pt-24 text-center">
        <LockKeyhole className="h-9 w-9 text-fog" strokeWidth={1.2} />
        <h1 className="display mt-8 text-3xl">{t("portal.title")}</h1>
        <p className="mt-6 text-sm leading-7 text-mist">{t("portal.invalidLink")}</p>
        <Link href="/" className={buttonVariants({ variant: "outline", className: "mt-10" })}>
          {t("common.home")}
        </Link>
      </div>
    );
  }

  const today = todayInTokyo();
  const showPin = isPinVisible(booking, today) && booking.checkinPin;
  const dateLong = (d: string) => formatDate(d, locale, { year: "numeric", month: "long", day: "numeric", weekday: "short" });
  const guide = localized(property, "checkinGuide", locale);
  const access = localized(property, "access", locale);
  const rules = localized(property, "houseRules", locale)
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const policyLines = describePolicy(normalizePolicy(property.cancellationPolicy), locale);
  const address = locale === "en" && property.addressEn ? property.addressEn : property.address;
  const mapsUrl =
    property.latitude != null && property.longitude != null
      ? `https://www.google.com/maps/search/?api=1&query=${property.latitude},${property.longitude}`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(property.address)}`;
  const receiptAvailable = Boolean(booking.paidAt) && booking.grandTotal - booking.refundAmount > 0;
  const active = booking.status === "confirmed";
  const addonNames = booking.selectedAddons.map((a) => `${locale === "en" ? a.nameEn : a.nameJa}${a.quantity > 1 ? ` ×${a.quantity}` : ""}`);

  return (
    <div className="mx-auto max-w-4xl px-5 pb-28 pt-28 md:px-10 md:pt-36">
      <p className="eyebrow">{property.name}</p>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <h1 className="display text-4xl md:text-5xl">{t("portal.title")}</h1>
        <Badge tone={STATUS_TONE[booking.status]}>{t(`portal.status_${booking.status}`)}</Badge>
      </div>
      <p className="mt-4 text-sm text-mist">
        {t("booking.bookingCode")} <span className="ml-2 font-caps tracking-[0.18em] text-paper">{booking.bookingCode}</span>
      </p>

      {active ? (
        <section className="mt-12 border border-amber/40 bg-ink-900 p-6 md:p-8">
          <div className="flex items-center gap-3">
            <KeyRound className="h-5 w-5 text-amber" strokeWidth={1.4} />
            <h2 className="eyebrow">{t("portal.pinTitle")}</h2>
          </div>
          {showPin ? (
            <>
              <p className="mt-5 font-caps text-5xl tracking-[0.4em] text-paper tabular-nums md:text-6xl">{booking.checkinPin}</p>
              <p className="mt-4 text-xs text-fog">{t("portal.pinNote", { time: property.checkInTime })}</p>
            </>
          ) : (
            <p className="mt-4 text-sm leading-7 text-mist">{t("portal.pinHidden", { date: dateLong(booking.checkIn) })}</p>
          )}
        </section>
      ) : null}

      <section className="mt-12 grid gap-px border border-line bg-line sm:grid-cols-2">
        <div className="bg-ink-950 p-6">
          <p className="text-[0.65rem] uppercase tracking-[0.22em] text-fog">{t("portal.stay")}</p>
          <p className="mt-3 text-paper">
            {dateLong(booking.checkIn)} <span className="text-xs text-fog">{property.checkInTime}〜</span>
          </p>
          <p className="mt-1 text-paper">
            → {dateLong(booking.checkOut)} <span className="text-xs text-fog">〜{property.checkOutTime}</span>
          </p>
          <p className="mt-2 text-xs text-mist">
            {t("common.nights", { count: booking.nights })} · {t(`booking.purpose_${booking.purpose}`)}
          </p>
        </div>
        <div className="bg-ink-950 p-6">
          <p className="text-[0.65rem] uppercase tracking-[0.22em] text-fog">{t("portal.guests")}</p>
          <p className="mt-3 text-paper">{t("portal.guestsValue", { adults: booking.adults, children: booking.children })}</p>
          <p className="mt-2 text-xs text-mist">{booking.guestName}</p>
          {addonNames.length ? <p className="mt-2 text-xs leading-5 text-fog">{addonNames.join(" / ")}</p> : null}
        </div>
        <div className="bg-ink-950 p-6 sm:col-span-2">
          <p className="text-[0.65rem] uppercase tracking-[0.22em] text-fog">{t("portal.payment")}</p>
          <div className="mt-3 flex flex-wrap items-baseline justify-between gap-4">
            <p className="price text-2xl text-paper">{formatJPY(booking.grandTotal, locale)}</p>
            <div className="text-right text-xs text-mist">
              {booking.paidAt ? (
                <p>
                  {t("portal.paidAt")}: {formatDateTime(booking.paidAt, locale)}
                </p>
              ) : null}
              {booking.refundAmount > 0 ? (
                <p className="mt-1 text-amber">
                  {t("portal.refunded")}: {formatJPY(booking.refundAmount, locale)}
                </p>
              ) : null}
            </div>
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            {receiptAvailable ? (
              <a
                href={`/api/stays/${booking.bookingCode}/receipt?t=${encodeURIComponent(token)}`}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <Download className="h-4 w-4" strokeWidth={1.5} /> {t("portal.receipt")}
              </a>
            ) : null}
            {active ? (
              <a
                href={icsDataUri(booking, property, `${property.name} (${booking.bookingCode})`)}
                download={`${booking.bookingCode}.ics`}
                className={buttonVariants({ variant: "ghost", size: "sm" })}
              >
                <CalendarPlus className="h-4 w-4" strokeWidth={1.5} /> {t("portal.addToCalendar")}
              </a>
            ) : null}
          </div>
          {receiptAvailable ? <p className="mt-3 text-[0.7rem] text-fog">{t("portal.receiptNote")}</p> : null}
        </div>
      </section>

      {active && guide ? (
        <Section title={t("portal.checkinGuide")}>
          <p className="whitespace-pre-line text-sm leading-8 text-mist">{guide}</p>
        </Section>
      ) : null}

      <Section title={t("portal.access")}>
        <p className="flex items-start gap-2 text-sm text-paper">
          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-amber" strokeWidth={1.5} />
          {active ? address : localized(property, "location", locale)}
        </p>
        {access ? <p className="mt-4 whitespace-pre-line text-sm leading-8 text-mist">{access}</p> : null}
        {active ? (
          <a href={mapsUrl} target="_blank" rel="noreferrer" className="mt-4 inline-block text-xs tracking-[0.18em] text-amber hover:underline">
            {t("villa.mapLink")} ↗
          </a>
        ) : null}
      </Section>

      {rules.length ? (
        <Section title={t("portal.houseRules")}>
          <ul className="space-y-2 text-sm leading-7 text-mist">
            <li>{t("villa.checkInOut", { checkIn: property.checkInTime, checkOut: property.checkOutTime })}</li>
            {rules.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Section title={t("portal.cancellation")}>
        <ul className="space-y-1 text-sm leading-7 text-mist">
          {policyLines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        {booking.cancellationReason && booking.status === "cancelled" ? (
          <p className="mt-4 text-xs text-fog">{booking.cancellationReason}</p>
        ) : null}
      </Section>

      <Section title={t("portal.contact")}>
        <p className="text-sm leading-7 text-mist">{t("portal.contactBody")}</p>
        {property.contactEmail ? (
          <a
            href={`mailto:${property.contactEmail}?subject=${encodeURIComponent(`[${booking.bookingCode}] ${property.name}`)}`}
            className="mt-4 inline-flex items-center gap-2 text-sm text-amber hover:underline"
          >
            <Mail className="h-4 w-4" strokeWidth={1.5} /> {property.contactEmail}
          </a>
        ) : (
          <Link href={`/villas/${property.slug}#inquiry`} className="mt-4 inline-flex items-center gap-2 text-sm text-amber hover:underline">
            <Mail className="h-4 w-4" strokeWidth={1.5} /> {t("portal.contactForm")}
          </Link>
        )}
      </Section>

      <div className="mt-16 border-t border-line pt-8 text-xs leading-6 text-fog">
        <p>
          {t(`villa.${LICENSE_LABEL_KEYS[property.licenseType]}`)}: {property.licenseNumber ?? "—"} · {t("villa.operator")}: {property.entityName}
        </p>
        <p className="mt-2">{t("booking.portalNote")}</p>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-14">
      <h2 className="eyebrow">{title}</h2>
      <div className="mt-5">{children}</div>
    </section>
  );
}
