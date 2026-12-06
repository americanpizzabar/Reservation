"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";

export function InquiryForm({ slug, defaultPurpose = "studio" }: { slug: string; defaultPurpose?: "studio" | "showroom" | "stay" }) {
  const t = useTranslations();
  const locale = useLocale();
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "failed">("idle");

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
          purpose: form.get("purpose"),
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
    return <p className="border border-success/30 p-6 text-sm leading-7 text-success">{t("inquiry.sent")}</p>;
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-5 md:grid-cols-2">
      <Field label={t("inquiry.purpose")} htmlFor="inq-purpose" className="md:col-span-2">
        <Select id="inq-purpose" name="purpose" defaultValue={defaultPurpose}>
          <option value="studio">{t("scenes.studio")}</option>
          <option value="showroom">{t("scenes.showroom")}</option>
          <option value="stay">{t("scenes.stay")}</option>
        </Select>
      </Field>
      <Field label={t("inquiry.name")} htmlFor="inq-name" required>
        <Input id="inq-name" name="name" required maxLength={100} autoComplete="name" />
      </Field>
      <Field label={t("inquiry.company")} htmlFor="inq-company">
        <Input id="inq-company" name="company" maxLength={150} autoComplete="organization" />
      </Field>
      <Field label={t("inquiry.email")} htmlFor="inq-email" required>
        <Input id="inq-email" name="email" type="email" required maxLength={200} autoComplete="email" />
      </Field>
      <Field label={t("inquiry.phone")} htmlFor="inq-phone">
        <Input id="inq-phone" name="phone" type="tel" maxLength={40} autoComplete="tel" />
      </Field>
      <Field label={t("inquiry.preferredDate")} htmlFor="inq-date">
        <Input id="inq-date" name="preferredDate" type="date" />
      </Field>
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
      <Field label={t("inquiry.message")} htmlFor="inq-message" required className="md:col-span-2">
        <Textarea id="inq-message" name="message" required maxLength={4000} rows={5} placeholder={t("inquiry.messagePlaceholder")} />
      </Field>
      <div className="flex items-center gap-6 md:col-span-2">
        <Button type="submit" variant="outline" disabled={status === "sending"}>
          {status === "sending" ? t("inquiry.sending") : t("inquiry.submit")}
        </Button>
        {status === "failed" ? <p className="text-sm text-danger">{t("inquiry.failed")}</p> : null}
      </div>
    </form>
  );
}
