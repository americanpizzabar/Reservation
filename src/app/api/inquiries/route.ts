import { after } from "next/server";
import { z } from "zod";
import { getDb } from "@/db/client";
import { inquiries } from "@/db/schema";
import { handleApiError, isoDateSchema, readJson, sharedRateLimit } from "@/lib/api";
import { sendInquiryNotification } from "@/lib/email/notifications";
import { newId } from "@/lib/ids";
import { countUse } from "@/lib/limits";
import { getPropertyBySlug } from "@/lib/properties";

const schema = z.object({
  slug: z.string().max(80).optional(),
  purpose: z.enum(["stay", "studio", "showroom"]),
  name: z.string().trim().min(1).max(100),
  company: z.string().trim().max(150).optional(),
  email: z.email().max(200),
  phone: z.string().trim().max(40).optional(),
  preferredDate: z.union([isoDateSchema, z.literal("")]).optional(),
  message: z.string().trim().min(1).max(4000),
  locale: z.enum(["ja", "en"]).default("ja"),
  website: z.string().max(0).optional(), // ハニーポット
});

/** 1日に送る通知メールの上限。いたずらで大量に送られても、予約の確認メールに使う送信枠を残す（内容は管理画面に残る） */
const DAILY_MAILS = 50;

/** POST /api/inquiries — 撮影・ショールーム利用などのお問い合わせ */
export async function POST(request: Request) {
  const limited = await sharedRateLimit(request, "inquiry", 5, 10 * 60_000);
  if (limited) return limited;
  const input = await readJson(request, schema);
  if (input instanceof Response) return input;
  try {
    const property = input.slug ? await getPropertyBySlug(input.slug) : null;
    const db = await getDb();
    const [inquiry] = await db
      .insert(inquiries)
      .values({
        id: newId("inq"),
        propertyId: property?.id ?? null,
        purpose: input.purpose,
        name: input.name,
        company: input.company || null,
        email: input.email.toLowerCase(),
        phone: input.phone || null,
        preferredDate: input.preferredDate || null,
        message: input.message,
        locale: input.locale,
      })
      .returning();
    after(async () => {
      try {
        const { count } = await countUse("inquiry-mail", 86_400_000);
        if (count <= DAILY_MAILS) await sendInquiryNotification(inquiry, property);
        else console.warn("[inquiry] 1日の通知メールの上限に達したため、メールは送りません（管理画面の「お問い合わせ」に残っています）");
      } catch (error) {
        console.error("[inquiry] email failed", (error as Error).message);
      }
    });
    return Response.json({ ok: true }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "inquiry");
  }
}
