/** よくある質問。人数・時刻・規定は物件データから差し込む（管理画面の変更と食い違わないように） */
import type { Property } from "@/db/schema";
import { describePolicy, fullRefundDays, normalizePolicy } from "@/lib/cancellation";
import { PARKING_SPACES } from "./site";

export type FaqItem = { id: string; q: string; a: string; link?: "location" | "guide" | "contact" };

export function faqItems(p: Property, locale: string): FaqItem[] {
  const ja = locale === "ja";
  const free = fullRefundDays(p.cancellationPolicy);
  const taxed = p.lodgingTaxPerPersonNight > 0;
  const policy = describePolicy(normalizePolicy(p.cancellationPolicy), locale, p.lodgingTaxPerPersonNight);
  return [
    {
      id: "private",
      q: ja ? "ほかの宿泊者と一緒になりますか？" : "Will we share the house with anyone?",
      a: ja
        ? "いいえ。建物と敷地をまるごとお使いいただく、一日一組の貸切です。"
        : "No. You book the entire house and its grounds, for one party at a time.",
    },
    {
      id: "guests",
      q: ja ? "何人まで泊まれますか？" : "How many people can stay?",
      a: ja
        ? `最大${p.maxGuests}名です（乳幼児を除く）。ベッドが${p.beds}台、人数が多い場合は寝室3に床置きマットレスを2枚ご用意しています。`
        : `Up to ${p.maxGuests} guests, not counting infants. There are ${p.beds} beds, and two floor mattresses in bedroom 3 for larger groups.`,
    },
    {
      id: "arrival",
      q: ja ? "鍵の受け渡しはどうなりますか？" : "How do we get in?",
      a: ja
        ? `玄関はスマートロックです。ご到着日の朝、予約確認ページに暗証番号が表示されます。${p.checkInTime}以降、番号を入力してお入りください。`
        : `The front door has a smart lock. Your PIN appears on your reservation page on the morning you arrive, and works from ${p.checkInTime}.`,
    },
    {
      id: "fuji",
      q: ja ? "富士山は必ず見えますか？" : "Will we definitely see Mt. Fuji?",
      a: ja
        ? "富士山は家の正面にありますが、雲に隠れる日もあります。もっとも見えやすいのは12月から2月、一日のなかでは早朝です。"
        : "The mountain stands directly in front of the house, but cloud can hide it. It is most often clear from December to February, and early in the morning.",
    },
    {
      id: "car",
      q: ja ? "車がなくても行けますか？" : "Do we need a car?",
      a: ja
        ? `新宿から山中湖平野まで高速バスで約2時間20分です。周辺を巡るなら車が便利で、敷地内に${PARKING_SPACES}台まで無料で停められます。冬は路面が凍ることがあるため、冬用タイヤでお越しください。`
        : `A highway bus runs from Shinjuku to Yamanakako Hirano in about 2 hours 20 minutes. A car makes it easier to explore, and you can park up to ${PARKING_SPACES} cars at the house for free. Roads can freeze in winter, so please come with winter tyres.`,
      link: "location",
    },
    {
      id: "cooking",
      q: ja ? "料理はできますか？" : "Can we cook?",
      a: ja
        ? "はい。4口のガスコンロ、オーブン、食洗機、炊飯器のほか、鍋、食器、油・塩・こしょうを揃えています。食材はご用意がありませんので、お持ちください。"
        : "Yes. There is a four-burner gas hob, an oven, a dishwasher and a rice cooker, along with pots, tableware, oil, salt and pepper. Please bring your own ingredients.",
    },
    {
      id: "deadline",
      q: ja ? "予約はいつまでできますか？" : "How late can we book?",
      a: ja
        ? "ご宿泊日の前日23:59（日本時間）まで承ります。当日のご予約はお受けしていません。"
        : "Until 23:59 Japan time on the day before you arrive. We don't take same-day bookings.",
    },
    {
      id: "price",
      q: ja ? "表示料金のほかに費用はかかりますか？" : "Are there any extra charges?",
      a: ja
        ? `お支払い前に、宿泊料金と清掃費${taxed ? "、宿泊税" : ""}をすべて含む総額を表示します。オプションを追加した場合のみ加算されます。`
        : `You see the full total before you pay, with the nightly rate${taxed ? ", cleaning fee and lodging tax" : " and cleaning fee"} included. Only options you add yourself cost more.`,
    },
    {
      id: "cancel",
      q: ja ? "予約後にキャンセルできますか？" : "Can we cancel after booking?",
      a: ja
        ? `${free != null ? `到着${free}日前までのキャンセルは全額返金します。` : ""}${policy.slice(free != null ? 1 : 0).join("。")}。`
        : `${free != null ? `Cancel up to ${free} days before arrival for a full refund. ` : ""}${policy.slice(free != null ? 1 : 0).join(". ")}.`,
      link: "guide",
    },
    {
      id: "registry",
      q: ja ? "予約時に宿泊者全員の情報が必要なのはなぜですか？" : "Why do you ask for every guest's details?",
      a: ja
        ? "日本の法令で、宿泊者全員の氏名・住所・職業の記録が義務付けられているためです。日本に住所のない外国籍の方は、国籍と旅券番号も必要です。"
        : "Japanese law requires us to record the name, address and occupation of everyone who stays. Guests from abroad without an address in Japan also need to give their nationality and passport number.",
    },
  ];
}
