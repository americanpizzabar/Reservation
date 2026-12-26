import { z } from "zod";
import { handleApiError, jsonError, readJson, sharedRateLimit, singleLine, stayRequestSchema, visitorKey } from "@/lib/api";
import { abandonPendingBooking, createCheckout, requiresPassport, type GuestInput } from "@/lib/booking/service";
import { isR2Enabled } from "@/lib/env";
import { getPropertyBySlug } from "@/lib/properties";
import { readToken } from "@/lib/signing";
import { ALLOWED_IMAGE_TYPES, MAX_PASSPORT_BYTES, headObject } from "@/lib/storage";

const guestSchema = z.object({
  fullName: singleLine(100).pipe(z.string().min(1)),
  email: z.union([z.email().max(200), z.literal("")]).optional(),
  phone: singleLine(40).optional(),
  address: singleLine(300).pipe(z.string().min(1)),
  occupation: singleLine(100).pipe(z.string().min(1)),
  nationality: z.string().trim().regex(/^[A-Za-z]{2}$/),
  hasJapaneseAddress: z.boolean(),
  passportNumber: singleLine(30).optional(),
  passportUploadToken: z.string().max(600).optional(),
});

const checkoutSchema = stayRequestSchema.extend({
  locale: z.enum(["ja", "en"]).default("ja"),
  guests: z.array(guestSchema).min(1).max(50),
  specialRequests: z.string().trim().max(2000).optional(),
  agreeTerms: z.literal(true),
  previousBooking: z.object({ id: z.string().max(64), token: z.string().max(200) }).optional(),
});

/**
 * POST /api/bookings/checkout
 * 決済直前のライブ検証 → 日程の仮ロック（10分）→ PaymentIntent 生成
 */
export async function POST(request: Request) {
  // 支払わずに日程を押さえ直し続けて、カレンダーを塞ぐことができないよう、1日の回数も限る
  const limited = (await sharedRateLimit(request, "checkout", 12, 10 * 60_000)) ?? (await sharedRateLimit(request, "checkout-day", 40, 86_400_000));
  if (limited) return limited;
  const input = await readJson(request, checkoutSchema);
  if (input instanceof Response) return input;

  try {
    const property = await getPropertyBySlug(input.slug);
    if (!property) return jsonError("not_found", "物件が見つかりません", 404);

    const guests: GuestInput[] = [];
    for (const [index, g] of input.guests.entries()) {
      let passportImageKey: string | undefined;
      if (g.passportUploadToken) {
        const payload = readToken(g.passportUploadToken);
        if (!payload?.startsWith("passport:")) {
          return jsonError("passport_upload_expired", "旅券画像の有効期限が切れました。もう一度アップロードしてください", 400, { index });
        }
        passportImageKey = payload.slice("passport:".length);
        if (isR2Enabled()) {
          const head = await headObject("private", passportImageKey);
          if (!head || head.size > MAX_PASSPORT_BYTES || (head.contentType && !ALLOWED_IMAGE_TYPES.includes(head.contentType))) {
            return jsonError("passport_upload_invalid", "旅券画像のアップロードを確認できませんでした。もう一度お試しください", 400, { index });
          }
        }
      }
      const guest: GuestInput = {
        fullName: g.fullName,
        email: g.email || undefined,
        phone: g.phone || undefined,
        address: g.address,
        occupation: g.occupation,
        nationality: g.nationality.toUpperCase(),
        hasJapaneseAddress: g.hasJapaneseAddress,
        passportNumber: g.passportNumber || undefined,
        passportImageKey,
      };
      if (requiresPassport(guest)) {
        if (!guest.passportNumber) return jsonError("passport_required", "旅券番号を入力してください", 400, { index });
        if (isR2Enabled() && !guest.passportImageKey) {
          return jsonError("passport_image_required", "旅券（パスポート）の写真をアップロードしてください", 400, { index });
        }
      }
      guests.push(guest);
    }

    if (input.previousBooking) {
      await abandonPendingBooking(input.previousBooking.id, input.previousBooking.token);
    }

    const result = await createCheckout({
      property,
      checkIn: input.checkIn,
      checkOut: input.checkOut,
      adults: input.adults,
      children: input.children,
      purpose: input.purpose,
      addons: input.addons,
      locale: input.locale,
      specialRequests: input.specialRequests,
      guests,
      clientKey: visitorKey(request),
    });
    return Response.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error, "checkout");
  }
}
