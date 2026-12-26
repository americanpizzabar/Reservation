import "server-only";
import type { ReactElement } from "react";
import { Resend } from "resend";
import { env, isEmailEnabled } from "@/lib/env";

const globalForResend = globalThis as unknown as { __luminaResend?: Resend };

/**
 * Resend でメール送信。未設定（デモ）時はログ出力のみで false を返す。
 * idempotencyKey を付けると、同じ key のメールは24時間に1通しか送られない（応答が途切れて送り直したときの二重送信を防ぐ）
 */
export async function sendEmail(input: {
  to: string | string[];
  subject: string;
  react: ReactElement;
  replyTo?: string;
  idempotencyKey?: string;
}): Promise<boolean> {
  // 件名にはお客様が入力した名前が入る。改行などがあると送信を断られるため、空白に置き換える
  const subject = input.subject.replace(/[\p{Cc}\u2028\u2029]+/gu, " ").trim();
  if (!isEmailEnabled()) {
    console.info(`[email:skipped] ${subject}`);
    return false;
  }
  globalForResend.__luminaResend ??= new Resend(env.resendApiKey);
  const { error } = await globalForResend.__luminaResend.emails.send(
    { from: env.emailFrom, to: input.to, subject, react: input.react, replyTo: input.replyTo },
    input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : undefined,
  );
  // 同じ key のメールを、すでに送っている（その後に内容だけが変わった）
  if (error && input.idempotencyKey && error.name === "invalid_idempotent_request") return true;
  if (error) {
    console.error("[email] send failed", error);
    throw new Error(`メール送信に失敗しました: ${error.message}`);
  }
  return true;
}
