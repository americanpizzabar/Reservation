"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import type { CancellationPolicy } from "@/lib/cancellation";
import { inputCls, labelCls } from "./ui";
import { cn } from "@/lib/utils";

/** キャンセル規定（チェックイン◯日前まで → 返金率%）の編集。JSONとしてフォーム送信 */
export function PolicyEditor({ initial }: { initial: CancellationPolicy }) {
  const [rules, setRules] = useState(initial.rules);
  const [refundCleaningFee, setCleaning] = useState(initial.refundCleaningFee);
  const [refundLodgingTax, setLodging] = useState(initial.refundLodgingTax);
  const value = JSON.stringify({ rules, refundCleaningFee, refundLodgingTax });
  const sorted = [...rules].sort((a, b) => b.daysBefore - a.daysBefore);

  return (
    <div>
      <input type="hidden" name="cancellationPolicy" value={value} />
      <p className={labelCls}>返金ルール（チェックイン◯日前まで → 宿泊料・オプションの返金率）</p>
      <div className="space-y-2">
        {rules.map((r, i) => (
          <div key={i} className="flex items-center gap-2 text-sm">
            <input
              type="number"
              min={0}
              max={365}
              value={r.daysBefore}
              onChange={(e) => setRules((p) => p.map((x, j) => (j === i ? { ...x, daysBefore: Number(e.target.value) } : x)))}
              className={cn(inputCls, "w-24 tabular-nums")}
              aria-label="日前"
            />
            <span className="text-xs text-mist">日前まで</span>
            <input
              type="number"
              min={0}
              max={100}
              value={r.refundPercent}
              onChange={(e) => setRules((p) => p.map((x, j) => (j === i ? { ...x, refundPercent: Number(e.target.value) } : x)))}
              className={cn(inputCls, "w-24 tabular-nums")}
              aria-label="返金率"
            />
            <span className="text-xs text-mist">% 返金</span>
            <button
              type="button"
              onClick={() => setRules((p) => p.filter((_, j) => j !== i))}
              disabled={rules.length <= 1}
              className="ml-1 cursor-pointer p-2 text-fog hover:text-danger disabled:opacity-30"
              aria-label="削除"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={() => setRules((p) => [...p, { daysBefore: 0, refundPercent: 0 }])}
        disabled={rules.length >= 10}
        className="mt-2 inline-flex cursor-pointer items-center gap-1 text-xs text-mist hover:text-amber"
      >
        <Plus className="h-3.5 w-3.5" /> ルールを追加
      </button>
      <div className="mt-4 space-y-2 text-xs text-mist">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={refundCleaningFee} onChange={(e) => setCleaning(e.target.checked)} className="accent-amber" />
          清掃費はキャンセル時に全額返金する（オフの場合は返金率を適用）
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={refundLodgingTax} onChange={(e) => setLodging(e.target.checked)} className="accent-amber" />
          宿泊税等は全額返金する
        </label>
      </div>
      <p className="mt-3 text-[0.7rem] leading-5 text-fog">
        プレビュー：{sorted.map((r) => `${r.daysBefore}日前まで${r.refundPercent}%`).join(" → ")}
      </p>
    </div>
  );
}
