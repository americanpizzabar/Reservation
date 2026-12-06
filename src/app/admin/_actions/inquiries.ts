"use server";

import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { getDb } from "@/db/client";
import { inquiries } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";

const STATUSES = ["new", "in_progress", "closed"] as const;

export async function updateInquiryStatusAction(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!(STATUSES as readonly string[]).includes(status)) return;
  const db = await getDb();
  await db
    .update(inquiries)
    .set({ status: status as (typeof STATUSES)[number] })
    .where(eq(inquiries.id, id));
  refresh();
}
