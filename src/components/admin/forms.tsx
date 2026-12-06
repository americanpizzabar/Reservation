"use client";

import { createContext, startTransition, useActionState, useContext, useEffect, useRef, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { ActionResult } from "@/lib/admin/action-result";
import { cn } from "@/lib/utils";
import { btnPrimary } from "./ui";

/** ActionForm の送信中状態（useFormStatus が拾えない場合の保険） */
const ActionPendingContext = createContext(false);

export function SubmitButton({
  children,
  className,
  pendingLabel = "処理中…",
  confirm,
  name,
  value,
}: {
  children: ReactNode;
  className?: string;
  pendingLabel?: string;
  confirm?: string;
  name?: string;
  value?: string;
}) {
  const status = useFormStatus();
  const actionPending = useContext(ActionPendingContext);
  const pending = status.pending || actionPending;
  return (
    <button
      type="submit"
      name={name}
      value={value}
      disabled={pending}
      className={className ?? btnPrimary}
      onClick={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      {pending ? pendingLabel : children}
    </button>
  );
}

/** Server Action の結果（成功・失敗メッセージ）を表示するフォーム */
export function ActionForm({
  action,
  children,
  className,
  resetOnSuccess = false,
}: {
  action: (prev: ActionResult, formData: FormData) => Promise<ActionResult>;
  children: ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
}) {
  const [state, formAction, isPending] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok && resetOnSuccess) ref.current?.reset();
  }, [state, resetOnSuccess]);
  return (
    <ActionPendingContext value={isPending}>
      <form
        ref={ref}
        // JS 無効時のフォールバック（プログレッシブエンハンスメント）
        action={formAction}
        onSubmit={(event) => {
          // React 19 は action 完了後に非制御フォームを既定値へ戻すため（エラー時も入力が消える）、
          // 送信を自前で行い、入力内容を保持する。リセットは resetOnSuccess の場合のみ。
          event.preventDefault();
          const submitter = (event.nativeEvent as SubmitEvent).submitter;
          const formData = new FormData(event.currentTarget, submitter);
          startTransition(() => formAction(formData));
        }}
        className={className}
      >
        {children}
        {state ? (
          <p role="status" className={cn("mt-3 text-xs leading-5", state.ok ? "text-success" : "text-danger")}>
            {state.message}
          </p>
        ) : null}
      </form>
    </ActionPendingContext>
  );
}
