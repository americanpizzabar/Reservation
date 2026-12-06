import "server-only";
import type { ReactElement } from "react";
import { Resend } from "resend";
import { env, isEmailEnabled } from "@/lib/env";

const globalForResend = globalThis as unknown as { __luminaResend?: Resend };

/** Resend でメール送信。未設定（デモ）時はログ出力のみで false を返す */
export async function sendEmail(input: { to: string | string[]; subject: string; react: ReactElement; replyTo?: string }): Promise<boolean> {
  if (!isEmailEnabled()) {
    console.info(`[email:skipped] ${input.subject} -> ${Array.isArray(input.to) ? input.to.join(",") : input.to}`);
    return false;
  }
  globalForResend.__luminaResend ??= new Resend(env.resendApiKey);
  const { error } = await globalForResend.__luminaResend.emails.send({
    from: env.emailFrom,
    to: input.to,
    subject: input.subject,
    react: input.react,
    replyTo: input.replyTo,
  });
  if (error) {
    console.error("[email] send failed", error);
    throw new Error(`メール送信に失敗しました: ${error.message}`);
  }
  return true;
}
