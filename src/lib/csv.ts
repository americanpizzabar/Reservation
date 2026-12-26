/** CSV生成（Excel/会計ソフト向けに UTF-8 BOM 付き・数式インジェクション対策済み） */
export type CsvValue = string | number | boolean | null | undefined;

export function csvCell(value: CsvValue): string {
  if (value === null || value === undefined) return "";
  let s = String(value);
  // 日本語の Excel は、全角の記号で始まる文字も数式とみなすことがある
  if (typeof value === "string" && /^[=+\-@＝＋－＠\t\r\n]/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(header: string[], rows: CsvValue[][]): string {
  const lines = [header.map(csvCell).join(","), ...rows.map((r) => r.map(csvCell).join(","))];
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}
