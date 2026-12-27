import { CalendarPlus, Download, KeyRound, LockKeyhole, MapPin } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LICENSE_LABEL_KEYS } from "@/components/site/license";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import type { Booking } from "@/db/schema";
import { Link } from "@/i18n/navigation";
import { getBookingForGuest, isPinVisible, isReceiptAvailable } from "@/lib/booking/service";
import { bookingPolicy } from "@/lib/booking/cancel";
import { describePolicy } from "@/lib/cancellation";
import { formatDate, todayInTokyo } from "@/lib/dates";
import { formatJPY } from "@/lib/money";
import { getPropertyById, localized, operatorName } from "@/lib/properties";
import { bookingTimes, type StayTimes } from "@/lib/stay-times";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

const STATUS_TONE = { confirmed: "success", pending_payment: "amber", cancelled: "danger", expired: "muted" } as const;

/** 宿泊日程の .ics（チェックイン〜チェックアウト時刻、JST→UTC） */
function icsDataUri(booking: Booking, times: StayTimes, title: string, address: string): string {
  const utc = (date: string, time: string) => {
    const [h, m] = time.split(":").map(Number);
    const d = new Date(`${date}T00:00:00Z`);
    d.setUTCHours((h || 0) - 9, m || 0, 0, 0);
    return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  };
  const esc = (v: string) => v.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, "\\n");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//LUMINA FUJI//Stay//EN",
    "BEGIN:VEVENT",
    `UID:${booking.bookingCode}@lumina-stay`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "")}`,
    `DTSTART:${utc(booking.checkIn, times.checkIn)}`,
    `DTEND:${utc(booking.checkOut, times.checkOut)}`,
    `SUMMARY:${esc(title)}`,
    `LOCATION:${esc(address)}`,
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
      <main className="tone-dark">
        <div className="mx-auto flex min-h-[80svh] max-w-2xl flex-col items-center justify-center px-5 pb-20 pt-32 text-center">
          <LockKeyhole className="h-9 w-9 text-faint" strokeWidth={1.3} aria-hidden />
          <h1 className="h-section mt-7">{t("portal.title")}</h1>
          <p className="lead mt-5">{t("portal.invalidLink")}</p>
          <Link href="/" className={buttonVariants({ variant: "outline", className: "mt-10" })}>
            {t("common.home")}
          </Link>
        </div>
      </main>
    );
  }

  const times = bookingTimes(booking, property);
  const today = todayInTokyo();
  const showPin = isPinVisible(booking, today) && booking.checkinPin;
  const dateLong = (d: string) => formatDate(d, locale, { year: "numeric", month: "long", day: "numeric", weekday: "short" });
  const guide = localized(property, "checkinGuide", locale);
  const access = localized(property, "access", locale);
  const rules = localized(property, "houseRules", locale)
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const policyLines = describePolicy(bookingPolicy(booking, property), locale, booking.taxTotal);
  const address = locale === "en" && property.addressEn ? property.addressEn : property.address;
  // 緯度・経度は公開ページ用のおおよその値なので、ここでは住所で検索する
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(property.address.replace(/[（(].*?[)）]/g, "").trim())}`;
  const receiptAvailable = isReceiptAvailable(booking);
  const active = booking.status === "confirmed";
  const addonNames = booking.selectedAddons.map((a) => `${locale === "en" ? a.nameEn : a.nameJa}${a.quantity > 1 ? ` ×${a.quantity}` : ""}`);

  return (
    <main className="tone-dark">
      <div className="mx-auto max-w-4xl px-5 pb-28 pt-[calc(var(--banner-h,0px)+7rem)] md:px-10 md:pt-[calc(var(--banner-h,0px)+10rem)]">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
          <h1 className="h-section">{t("portal.title")}</h1>
          <Badge tone={STATUS_TONE[booking.status]}>{t(`portal.status_${booking.status}`)}</Badge>
        </div>
        <p className="mt-4 text-base text-soft">
          {t("booking.bookingCode")} <span className="ml-2 tabular-nums text-fg">{booking.bookingCode}</span>
        </p>

        {active ? (
          <section className="mt-12 border border-accent bg-surface p-6 md:p-9">
            <h2 className="flex items-center gap-3 text-base font-medium text-fg">
              <KeyRound className="h-5 w-5 text-accent" strokeWidth={1.5} aria-hidden />
              {t("portal.pinTitle")}
            </h2>
            {showPin ? (
              <>
                <p className="mt-5 text-5xl font-medium tracking-[0.3em] text-fg tabular-nums md:text-6xl">{booking.checkinPin}</p>
                <p className="mt-4 text-[0.95rem] text-soft">{t("portal.pinNote", { time: times.checkIn })}</p>
              </>
            ) : (
              <p className="body mt-3">{t("portal.pinHidden", { date: dateLong(booking.checkIn) })}</p>
            )}
          </section>
        ) : null}

        <dl className="mt-12 grid border-t border-rule sm:grid-cols-2 sm:gap-x-10">
          <Item label={t("common.checkIn")} note={t("guide.from", { time: times.checkIn })}>
            {dateLong(booking.checkIn)}
          </Item>
          <Item label={t("common.checkOut")} note={t("guide.until", { time: times.checkOut })}>
            {dateLong(booking.checkOut)}
          </Item>
          <Item
            label={t("portal.stay")}
            note={addonNames.length ? addonNames.join(locale === "ja" ? "、" : ", ") : undefined}
          >
            {t("common.nights", { count: booking.nights })}
            {booking.purpose === "stay" ? null : `${locale === "ja" ? "・" : ", "}${t(`booking.purpose_${booking.purpose}`)}`}
          </Item>
          <Item label={t("portal.guests")} note={booking.guestName}>
            {t("portal.guestsValue", { adults: booking.adults, children: booking.children })}
          </Item>
        </dl>

        <section className="mt-14">
          <h2 className="h-sub">{t("portal.payment")}</h2>
          <div className="mt-5 flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2 border-t border-rule pt-5">
            <p className="price font-display text-[2.2rem] font-medium leading-none text-fg">{formatJPY(booking.grandTotal, locale)}</p>
            <div className="text-[0.95rem] leading-7 text-soft">
              {booking.paidAt ? (
                <p>
                  {t("portal.paidAt")}: {dateLong(todayInTokyo(booking.paidAt))}
                </p>
              ) : null}
              {booking.refundAmount > 0 ? (
                <p className="text-accent">
                  {t("portal.refunded")}: {formatJPY(booking.refundAmount, locale)}
                </p>
              ) : null}
            </div>
          </div>
          <div className="mt-7 flex flex-wrap gap-3">
            {receiptAvailable ? (
              <a href={`/api/stays/${booking.bookingCode}/receipt?t=${encodeURIComponent(token)}`} className={buttonVariants({ variant: "outline" })}>
                <Download className="h-4 w-4" strokeWidth={1.6} aria-hidden /> {t("portal.receipt")}
              </a>
            ) : null}
            {active ? (
              <a
                href={icsDataUri(booking, times, `${property.name} (${booking.bookingCode})`, address)}
                download={`${booking.bookingCode}.ics`}
                className={buttonVariants({ variant: "outline" })}
              >
                <CalendarPlus className="h-4 w-4" strokeWidth={1.6} aria-hidden /> {t("portal.addToCalendar")}
              </a>
            ) : null}
          </div>
          {receiptAvailable && property.issueQualifiedInvoice ? <p className="label mt-3">{t("portal.receiptNote")}</p> : null}
        </section>

        {active && guide ? (
          <Section title={t("portal.checkinGuide")}>
            <p className="body whitespace-pre-line">{guide}</p>
          </Section>
        ) : null}

        <Section title={t("portal.access")}>
          <p className="flex items-start gap-3 text-base leading-7 text-fg">
            <MapPin className="mt-1 h-5 w-5 shrink-0 text-accent" strokeWidth={1.5} aria-hidden />
            {active ? address : localized(property, "location", locale)}
          </p>
          {access ? <p className="body mt-4 whitespace-pre-line">{access}</p> : null}
          {active ? (
            <a href={mapsUrl} target="_blank" rel="noreferrer" className="text-link mt-4 inline-block text-base">
              {t("location.mapLink")}
            </a>
          ) : null}
        </Section>

        {rules.length ? (
          <Section title={t("portal.houseRules")}>
            <Lines items={[t("guide.checkInOut", { checkIn: times.checkIn, checkOut: times.checkOut }), ...rules]} />
          </Section>
        ) : null}

        <Section title={t("portal.cancellation")}>
          <Lines items={policyLines} />
          {booking.cancellationReason && booking.status === "cancelled" ? <p className="label mt-4">{booking.cancellationReason}</p> : null}
        </Section>

        <Section title={t("portal.contact")}>
          <p className="body">{t("portal.contactBody")}</p>
          <p className="mt-4">
            {property.contactEmail ? (
              <a
                href={`mailto:${property.contactEmail}?subject=${encodeURIComponent(`[${booking.bookingCode}] ${property.name}`)}`}
                className="text-link text-base"
              >
                {property.contactEmail}
              </a>
            ) : (
              <Link href="/contact" className="text-link text-base">
                {t("portal.contactForm")}
              </Link>
            )}
          </p>
        </Section>

        <div className="mt-16 border-t border-rule pt-7 text-sm leading-7 text-faint">
          <p>
            {t(`license.${LICENSE_LABEL_KEYS[property.licenseType]}`)}: {property.licenseNumber ?? "—"}
          </p>
          <p>
            {t("license.operator")}: {operatorName(property, locale)}
          </p>
          <p className="mt-3">{t("booking.portalNote")}</p>
        </div>
      </div>
    </main>
  );
}

function Item({ label, note, children }: { label: string; note?: string; children: React.ReactNode }) {
  return (
    <div className="border-b border-rule py-5">
      <dt className="label">{label}</dt>
      <dd className="mt-1 text-lg text-fg">
        {children}
        {note ? <span className="mt-0.5 block text-[0.95rem] leading-7 text-soft">{note}</span> : null}
      </dd>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-14">
      <h2 className="h-sub">{title}</h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Lines({ items }: { items: string[] }) {
  return (
    <ul className="border-t border-rule">
      {items.map((l) => (
        <li key={l} className="body border-b border-rule py-3.5">
          {l}
        </li>
      ))}
    </ul>
  );
}
