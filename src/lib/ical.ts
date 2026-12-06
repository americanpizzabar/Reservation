/**
 * iCal（RFC 5545）の最小実装：Airbnb等のエクスポートを取り込み、自社予約をエクスポートする。
 */
import { addDays, eachNight, todayInTokyo, type ISODate } from "./dates";

export type IcalEvent = {
  uid?: string;
  summary?: string;
  status?: string;
  start: ISODate;
  end: ISODate;
};

function unescapeText(value: string): string {
  return value.replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1");
}

function escapeText(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/([,;])/g, "\\$1");
}

function parseIcalDate(raw: string): ISODate | undefined {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(raw.trim());
  if (!m) return undefined;
  if (!m[4]) return `${m[1]}-${m[2]}-${m[3]}`;
  if (m[7] === "Z") {
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0)));
    return todayInTokyo(d);
  }
  return `${m[1]}-${m[2]}-${m[3]}`;
}

export function parseIcal(text: string): IcalEvent[] {
  const lines = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/\n[ \t]/g, "").split("\n");
  const events: IcalEvent[] = [];
  let current: Partial<IcalEvent> | null = null;
  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (!line) continue;
    if (line.toUpperCase() === "BEGIN:VEVENT") {
      current = {};
      continue;
    }
    if (line.toUpperCase() === "END:VEVENT") {
      if (current?.start) {
        const end = current.end && current.end > current.start ? current.end : addDays(current.start, 1);
        events.push({ uid: current.uid, summary: current.summary, status: current.status, start: current.start, end });
      }
      current = null;
      continue;
    }
    if (!current) continue;
    const idx = line.indexOf(":");
    if (idx < 0) continue;
    const name = line.slice(0, idx).split(";")[0].toUpperCase();
    const value = line.slice(idx + 1);
    switch (name) {
      case "DTSTART":
        current.start = parseIcalDate(value);
        break;
      case "DTEND":
        current.end = parseIcalDate(value);
        break;
      case "UID":
        current.uid = value.trim();
        break;
      case "SUMMARY":
        current.summary = unescapeText(value);
        break;
      case "STATUS":
        current.status = value.trim().toUpperCase();
        break;
    }
  }
  return events;
}

/** イベントからブロックすべき「泊」の集合を作る（キャンセル済みイベントは除外） */
export function blockedNightsFromEvents(events: IcalEvent[]): Set<ISODate> {
  const nights = new Set<ISODate>();
  for (const ev of events) {
    if (ev.status === "CANCELLED") continue;
    for (const d of eachNight(ev.start, ev.end)) nights.add(d);
  }
  return nights;
}

/** 連続する泊を [start, end) の範囲にまとめる */
export function nightsToRanges(dates: ISODate[]): { start: ISODate; end: ISODate }[] {
  const sorted = [...new Set(dates)].sort();
  const ranges: { start: ISODate; end: ISODate }[] = [];
  for (const d of sorted) {
    const last = ranges[ranges.length - 1];
    if (last && last.end === d) last.end = addDays(d, 1);
    else ranges.push({ start: d, end: addDays(d, 1) });
  }
  return ranges;
}

function foldLine(line: string): string {
  const bytes = Buffer.from(line, "utf8");
  if (bytes.length <= 75) return line;
  const parts: string[] = [];
  let current = "";
  let currentBytes = 0;
  for (const ch of line) {
    const len = Buffer.byteLength(ch, "utf8");
    if (currentBytes + len > (parts.length === 0 ? 75 : 74)) {
      parts.push(current);
      current = "";
      currentBytes = 0;
    }
    current += ch;
    currentBytes += len;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

function formatDateValue(date: ISODate): string {
  return date.replace(/-/g, "");
}

function formatStamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

export function buildIcal(input: {
  calendarName: string;
  events: { uid: string; start: ISODate; end: ISODate; summary: string; description?: string }[];
  now?: Date;
}): string {
  const stamp = formatStamp(input.now ?? new Date());
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//LUMINA//Direct Booking Platform//JA",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(input.calendarName)}`,
  ];
  for (const ev of input.events) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${ev.uid}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${formatDateValue(ev.start)}`,
      `DTEND;VALUE=DATE:${formatDateValue(ev.end)}`,
      `SUMMARY:${escapeText(ev.summary)}`,
    );
    if (ev.description) lines.push(`DESCRIPTION:${escapeText(ev.description)}`);
    lines.push("TRANSP:OPAQUE", "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}
