"use client";

import { Upload } from "lucide-react";
import { useState } from "react";
import { addMediaAction } from "@/app/admin/_actions/properties";
import { MEDIA_CATEGORY_LABEL } from "@/lib/admin/labels";
import { ActionForm, SubmitButton } from "./forms";
import { btnPrimary, inputCls, labelCls, selectCls } from "./ui";

/** R2 公開バケットへ直接アップロード → メディア登録 */
export function MediaUploader({ propertyId }: { propertyId: string }) {
  const [state, setState] = useState<{ url: string; key: string; type: "image" | "video" } | null>(null);
  const [status, setStatus] = useState<"idle" | "uploading" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setStatus("uploading");
    setError(null);
    try {
      const res = await fetch("/api/admin/media/upload-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ propertyId, contentType: file.type, size: file.size }),
      });
      const data = await res.json();
      if (!res.ok || !data.enabled) throw new Error(data.message ?? "アップロードURLを取得できませんでした");
      const put = await fetch(data.uploadUrl, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
      if (!put.ok) throw new Error(`アップロードに失敗しました（${put.status}）`);
      setState({ url: data.publicUrl, key: data.key, type: file.type.startsWith("video/") ? "video" : "image" });
      setStatus("idle");
    } catch (e) {
      setStatus("error");
      setError((e as Error).message);
    }
  }

  return (
    <ActionForm action={addMediaAction} className="space-y-3" resetOnSuccess>
      <input type="hidden" name="propertyId" value={propertyId} />
      <input type="hidden" name="url" value={state?.url ?? ""} />
      <input type="hidden" name="r2Key" value={state?.key ?? ""} />
      <input type="hidden" name="mediaType" value={state?.type ?? "image"} />
      <label className="flex h-24 cursor-pointer flex-col items-center justify-center gap-2 border border-dashed border-line-strong text-xs text-mist hover:border-amber/60">
        <Upload className="h-4 w-4" />
        {status === "uploading" ? "アップロード中…" : state ? "アップロード済み（別のファイルを選ぶと置き換え）" : "写真・動画を選択（JPEG/PNG/WebP/AVIF/MP4）"}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm"
          className="sr-only"
          onChange={(e) => onFile(e.target.files?.[0])}
        />
      </label>
      {error ? <p className="text-xs text-danger">{error}</p> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <label>
          <span className={labelCls}>カテゴリ</span>
          <select name="category" className={selectCls} defaultValue="living">
            {Object.entries(MEDIA_CATEGORY_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className={labelCls}>並び順</span>
          <input name="sortOrder" type="number" defaultValue={100} className={inputCls} />
        </label>
        <label>
          <span className={labelCls}>代替テキスト（日本語）</span>
          <input name="altJa" className={inputCls} />
        </label>
        <label>
          <span className={labelCls}>代替テキスト（英語）</span>
          <input name="altEn" className={inputCls} />
        </label>
      </div>
      <label className="flex items-center gap-2 text-xs text-mist">
        <input type="checkbox" name="isHero" className="accent-amber" /> トップページのいちばん上に使用
      </label>
      <SubmitButton className={btnPrimary}>{state ? "登録する" : "ファイルを選択してください"}</SubmitButton>
    </ActionForm>
  );
}
