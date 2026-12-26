"use client";

import { Check, LoaderCircle, Upload } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Checkbox, Field, Input, Select } from "@/components/ui/field";
import { cn } from "@/lib/utils";

export type GuestFormState = {
  fullName: string;
  email: string;
  phone: string;
  address: string;
  occupation: string;
  nationality: string;
  hasJapaneseAddress: boolean;
  passportNumber: string;
  passportUploadToken: string;
  passportFileName: string;
  sameAddress: boolean;
};

export function emptyGuest(locale: string): GuestFormState {
  return {
    fullName: "",
    email: "",
    phone: "",
    address: "",
    occupation: "",
    nationality: locale === "ja" ? "JP" : "",
    hasJapaneseAddress: locale === "ja",
    passportNumber: "",
    passportUploadToken: "",
    passportFileName: "",
    sameAddress: false,
  };
}

export function needsPassport(g: Pick<GuestFormState, "nationality" | "hasJapaneseAddress">) {
  return Boolean(g.nationality) && g.nationality !== "JP" && !g.hasJapaneseAddress;
}

const MIME_BY_EXT: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic", heif: "image/heif" };

export function GuestForm({
  index,
  value,
  onChange,
  countries,
  uploadEnabled,
  quoteToken,
  errors,
}: {
  index: number;
  value: GuestFormState;
  onChange: (patch: Partial<GuestFormState>) => void;
  countries: { code: string; name: string }[];
  uploadEnabled: boolean;
  quoteToken: string | null;
  errors: Partial<Record<keyof GuestFormState, string>>;
}) {
  const t = useTranslations("booking");
  const tc = useTranslations("common");
  const te = useTranslations("errors");
  const primary = index === 0;
  const id = (f: string) => `g${index}-${f}`;
  const passport = needsPassport(value);
  const [upload, setUpload] = useState<"idle" | "uploading" | "done" | "error">(value.passportUploadToken ? "done" : "idle");
  const [uploadError, setUploadError] = useState<string | null>(null);

  async function onFile(file: File | undefined) {
    if (!file || !quoteToken) return;
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    const contentType = file.type || MIME_BY_EXT[ext] || "application/octet-stream";
    const fail = (code?: string) => {
      setUpload("error");
      setUploadError(code && te.has(code) ? te(code) : t("errorGeneric"));
    };
    setUpload("uploading");
    setUploadError(null);
    try {
      const res = await fetch("/api/uploads/passport", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quoteToken, contentType, size: file.size }),
      });
      const data = await res.json();
      if (!res.ok) return fail(data.error);
      if (!data.enabled) {
        setUpload("idle");
        return;
      }
      const put = await fetch(data.uploadUrl, { method: "PUT", headers: { "Content-Type": contentType }, body: file });
      if (!put.ok) return fail();
      onChange({ passportUploadToken: data.keyToken, passportFileName: file.name });
      setUpload("done");
    } catch {
      fail();
    }
  }

  return (
    <fieldset className="border-t border-rule-strong pt-6">
      <legend className="h-sub float-left mb-6 w-full">{primary ? t("representative") : t("companion", { index, number: index + 1 })}</legend>
      <div className="clear-both grid gap-6 md:grid-cols-2">
        <Field label={t("fullName")} htmlFor={id("name")} required error={errors.fullName} className="md:col-span-2">
          <Input
            id={id("name")}
            value={value.fullName}
            onChange={(e) => onChange({ fullName: e.target.value })}
            placeholder={t("fullNamePlaceholder")}
            autoComplete={primary ? "name" : "off"}
            aria-invalid={Boolean(errors.fullName)}
            maxLength={100}
          />
        </Field>
        {primary ? (
          <>
            <Field label={t("email")} htmlFor={id("email")} required error={errors.email}>
              <Input
                id={id("email")}
                type="email"
                value={value.email}
                onChange={(e) => onChange({ email: e.target.value })}
                autoComplete="email"
                aria-invalid={Boolean(errors.email)}
                maxLength={200}
              />
            </Field>
            <Field label={t("phone")} htmlFor={id("phone")} required error={errors.phone}>
              <Input
                id={id("phone")}
                type="tel"
                value={value.phone}
                onChange={(e) => onChange({ phone: e.target.value })}
                autoComplete="tel"
                aria-invalid={Boolean(errors.phone)}
                maxLength={40}
              />
            </Field>
          </>
        ) : null}
        <Field label={t("nationality")} htmlFor={id("nat")} required error={errors.nationality}>
          <Select
            id={id("nat")}
            value={value.nationality}
            onChange={(e) =>
              onChange({ nationality: e.target.value, hasJapaneseAddress: e.target.value === "JP" ? true : value.hasJapaneseAddress })
            }
            aria-invalid={Boolean(errors.nationality)}
          >
            <option value="">—</option>
            {countries.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("occupation")} htmlFor={id("occ")} required error={errors.occupation}>
          <Input
            id={id("occ")}
            value={value.occupation}
            onChange={(e) => onChange({ occupation: e.target.value })}
            placeholder={t("occupationPlaceholder")}
            aria-invalid={Boolean(errors.occupation)}
            maxLength={100}
          />
        </Field>
        {value.nationality && value.nationality !== "JP" ? (
          <div className="md:col-span-2">
            <p id={id("jp")} className="mb-2 text-sm text-soft">
              {t("hasJapaneseAddress")}
            </p>
            <div className="flex gap-2" role="group" aria-labelledby={id("jp")}>
              {[true, false].map((v) => (
                <button
                  key={String(v)}
                  type="button"
                  onClick={() => onChange({ hasJapaneseAddress: v })}
                  className={cn(
                    "min-h-12 cursor-pointer border px-7 text-base transition-colors",
                    value.hasJapaneseAddress === v ? "border-accent text-accent" : "border-rule-strong text-soft hover:text-fg",
                  )}
                  aria-pressed={value.hasJapaneseAddress === v}
                >
                  {v ? tc("yes") : tc("no")}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        <Field label={t("address")} htmlFor={id("addr")} required error={errors.address} className="md:col-span-2">
          {!primary ? (
            <Checkbox
              className="mb-3"
              checked={value.sameAddress}
              onChange={(e) => onChange({ sameAddress: e.target.checked })}
              label={t("sameAddress")}
            />
          ) : null}
          {!value.sameAddress ? (
            <Input
              id={id("addr")}
              value={value.address}
              onChange={(e) => onChange({ address: e.target.value })}
              placeholder={t("addressPlaceholder")}
              autoComplete={primary ? "street-address" : "off"}
              aria-invalid={Boolean(errors.address)}
              maxLength={300}
            />
          ) : null}
        </Field>
        {passport ? (
          <div className="grid gap-6 border-t border-rule pt-6 md:col-span-2 md:grid-cols-2">
            <p className="text-[0.95rem] leading-7 text-accent md:col-span-2">{t("passportRequired")}</p>
            <Field label={t("passportNumber")} htmlFor={id("pp")} required error={errors.passportNumber}>
              <Input
                id={id("pp")}
                value={value.passportNumber}
                onChange={(e) => onChange({ passportNumber: e.target.value.toUpperCase() })}
                aria-invalid={Boolean(errors.passportNumber)}
                maxLength={30}
                autoComplete="off"
              />
            </Field>
            {uploadEnabled ? (
              <Field label={t("passportImage")} required error={errors.passportUploadToken ?? uploadError ?? undefined} hint={t("passportImageHint")}>
                <label
                  className={cn(
                    "flex h-13 cursor-pointer items-center gap-3 border border-dashed px-4 text-base transition-colors has-focus-visible:outline-2 has-focus-visible:outline-accent",
                    upload === "done" ? "border-success/60 text-success" : "border-rule-strong text-soft hover:border-accent",
                  )}
                >
                  {upload === "uploading" ? (
                    <LoaderCircle className="h-4 w-4 animate-spin" />
                  ) : upload === "done" ? (
                    <Check className="h-4 w-4" />
                  ) : (
                    <Upload className="h-4 w-4" />
                  )}
                  <span className="truncate">
                    {upload === "uploading" ? t("passportUploading") : upload === "done" ? `${t("passportUploaded")}: ${value.passportFileName}` : t("passportImage")}
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
                    className="sr-only"
                    aria-label={t("passportImage")}
                    aria-invalid={Boolean(errors.passportUploadToken)}
                    onChange={(e) => onFile(e.target.files?.[0])}
                  />
                </label>
              </Field>
            ) : (
              <p className="self-end text-[0.95rem] leading-7 text-soft">{t("passportStorageDisabled")}</p>
            )}
          </div>
        ) : null}
      </div>
    </fieldset>
  );
}
