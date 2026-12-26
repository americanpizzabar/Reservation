"use client";

import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Suspense, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";

type InquiryPurpose = "stay" | "studio" | "showroom";
const PURPOSES: InquiryPurpose[] = ["stay", "studio", "showroom"];

/** /contact?purpose=studio のように用件つきで開かれたら、その用件を選んでおく */
function PurposeFromUrl({ onChange }: { onChange: (purpose: InquiryPurpose) => void }) {
  const requested = useSearchParams().get("purpose");
  useEffect(() => {
    const purpose = PURPOSES.find((p) => p === requested);
    if (purpose) onChange(purpose);
  }, [requested, onChange]);
  return null;
}

export function InquiryForm({ slug }: { slug: string }) {
  const t = useTranslations("inquiry");
  const locale = useLocale();
  const [purpose, setPurpose] = useState<InquiryPurpose>("stay");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const done = useRef<HTMLDivElement>(null);

  // 送信後は結果の文章へ移動して読み上げる
  useEffect(() => {
    if (status === "sent") done.current?.focus();
  }, [status]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setStatus("sending");
    try {
      const res = await fetch("/api/inquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug,
          locale,
          purpose,
          name: form.get("name"),
          company: form.get("company") || undefined,
          email: form.get("email"),
          phone: form.get("phone") || undefined,
          preferredDate: form.get("preferredDate") || undefined,
          message: form.get("message"),
          website: form.get("website") || undefined,
        }),
      });
      setStatus(res.ok ? "sent" : "failed");
    } catch {
      setStatus("failed");
    }
  }

  if (status === "sent") {
    return (
      <div ref={done} tabIndex={-1} className="border-t border-rule-strong pt-6 focus:outline-none">
        <h2 className="h-sub">{t("sentTitle")}</h2>
        <p className="body mt-2">{t("sent")}</p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-6 md:grid-cols-2">
      <Suspense fallback={null}>
        <PurposeFromUrl onChange={setPurpose} />
      </Suspense>
      <Field label={t("purpose")} htmlFor="inq-purpose" className="md:col-span-2">
        <Select id="inq-purpose" name="purpose" value={purpose} onChange={(e) => setPurpose(e.target.value as InquiryPurpose)}>
          {PURPOSES.map((p) => (
            <option key={p} value={p}>
              {t(`purpose_${p}`)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t("name")} htmlFor="inq-name" required>
        <Input id="inq-name" name="name" required maxLength={100} autoComplete="name" />
      </Field>
      <Field label={t("email")} htmlFor="inq-email" required>
        <Input id="inq-email" name="email" type="email" required maxLength={200} autoComplete="email" />
      </Field>
      {purpose === "stay" ? null : (
        <Field label={t("company")} htmlFor="inq-company" className="md:col-span-2">
          <Input id="inq-company" name="company" maxLength={150} autoComplete="organization" />
        </Field>
      )}
      <Field label={t("phone")} htmlFor="inq-phone">
        <Input id="inq-phone" name="phone" type="tel" maxLength={40} autoComplete="tel" />
      </Field>
      <Field label={t("preferredDate")} htmlFor="inq-date">
        <Input id="inq-date" name="preferredDate" type="date" />
      </Field>
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
      <Field label={t("message")} htmlFor="inq-message" required hint={t(`messageHint_${purpose}`)} className="md:col-span-2">
        <Textarea id="inq-message" name="message" required maxLength={4000} rows={6} />
      </Field>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4 md:col-span-2">
        <Button type="submit" size="lg" disabled={status === "sending"}>
          {status === "sending" ? t("sending") : t("submit")}
        </Button>
        {status === "failed" ? (
          <p className="text-base text-alert" role="alert">
            {t("failed")}
          </p>
        ) : null}
      </div>
    </form>
  );
}
