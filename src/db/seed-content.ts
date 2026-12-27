/**
 * LUMINA FUJI の初期データ。管理画面から自由に編集・差し替えできます。
 * 内容は Airbnb の掲載情報と物件写真（src/content/photos.ts）に基づきます。
 * 運営者名・インボイス番号・料金・清掃費・キャンセル規定・オプションは仮の値です（本番での違いは LIVE_PROPERTY）。
 * 宿泊税は、山中湖村で導入を確認できていないため 0 にしています（課税される場合は管理画面で1人1泊の金額を入力）。
 */
import { GALLERY_ORDER, PHOTOS, photoUrl, type PhotoKey } from "@/content/photos";
import { DEFAULT_CANCELLATION_POLICY } from "@/lib/cancellation";
import type { BookingPurpose, MediaCategory, NewProperty } from "./schema";

export type SeedMedia = {
  url: string;
  category: MediaCategory;
  isHero?: boolean;
  altJa: string;
  altEn: string;
};

export type SeedAddon = {
  key: string;
  nameJa: string;
  nameEn: string;
  descriptionJa: string;
  descriptionEn: string;
  price: number;
  pricingType: "per_stay" | "per_night" | "per_guest" | "per_unit";
  unitLabelJa?: string;
  unitLabelEn?: string;
  maxQuantity?: number;
  purposes: BookingPurpose[];
  isActive?: boolean;
};

export type SeedProperty = {
  property: Omit<NewProperty, "icalExportToken"> & { id: string };
  media: SeedMedia[];
  addons: SeedAddon[];
};

/**
 * 本番のデータベースに入れるときに差し替える値。
 * 架空の会社名と登録番号は載せず、他の予約サイトとの連携は「未設定」から始める（決まるまで実際の予約は受けない）。
 */
export const LIVE_PROPERTY = {
  entityName: "LUMINA FUJI 運営者（名称は準備中）",
  entityNameEn: "The operator of LUMINA FUJI (name to be added)",
  invoiceRegistrationNumber: null,
  issueQualifiedInvoice: false,
  syncProvider: "airbnb_mirror",
  externalPropertyId: null,
} satisfies Partial<NewProperty>;

const FUJI_HOUSE_RULES_JA = `宿泊ゲストの定員は7名です（乳幼児を除く）。申告人数を超えるご宿泊が判明した場合は、違約金として宿泊料金の2倍を申し受けます
建物内は全面禁煙です（ベイプ・電子タバコを含む）
大量の香水・お香のご使用はお控えください。においが残り次のご予約に影響した場合は、損害金を申し受けます
周囲には住宅が隣接しています。21:00〜7:00は大きな声での会話や音楽などをお控えください
ペットの同伴はご遠慮ください
玄関はスマートロックです。チェックイン・チェックアウトは無人で行っていただきます
ゴミは館内のご案内に従って分別してください`;

const FUJI_HOUSE_RULES_EN = `Maximum 7 guests (infants not counted). If more guests stay than registered, a penalty of twice the stay price will be charged
No smoking anywhere in the building (including vapes and e-cigarettes)
Please avoid heavy perfume and do not burn incense. If lingering odours affect the next booking, we will charge for damages
Houses stand nearby: please keep voices and music down between 21:00 and 7:00
Pets are not allowed
The front door has a smart lock; check-in and check-out are self-service
Please sort your rubbish as explained in the house guide`;

/** ヒーローに使う写真（1枚目がトップページと予約画面の主役） */
const HERO_PHOTOS: PhotoKey[] = ["diamond-fuji"];

export const SEED_PROPERTIES: SeedProperty[] = [
  {
    property: {
      id: "prop_lumina_fuji",
      slug: "lumina-fuji",
      name: "LUMINA FUJI",
      taglineJa: "全室に富士を、灯りに太陽を。",
      taglineEn: "Mt. Fuji from every room. Light as gentle as the sun.",
      descriptionJa:
        "山中湖・平野エリアの静かな場所に建つ、2,000㎡の敷地の一棟貸切ヴィラ。リビングやダイニングはもちろん、すべての部屋から正面に富士山を望みます。朝日に染まる赤富士から夕暮れのシルエットまで、時間とともに変わる景色をお楽しみください。館内の照明はすべて、太陽光に近い有機EL。ブルーライトを抑えたやさしい光が、旅先でのくつろぎと眠りを支えます。最大7名まで、一日一組の完全貸切です。",
      descriptionEn:
        "A whole-house private villa on a 2,000 m² plot in the quiet Hirano area of Lake Yamanaka. Mt. Fuji stands directly ahead from every room, not only the living and dining spaces, and it changes by the hour: red at sunrise, a silhouette at dusk. Every lamp in the house is OLED, a soft, sun-like light with less blue in it that helps you unwind and sleep. For up to 7 guests, one party at a time.",
      locationJa: "山梨県・山中湖村",
      locationEn: "Lake Yamanaka, Yamanashi",
      entityName: "LUMINA合同会社（サンプル）",
      entityNameEn: "LUMINA LLC (sample)",
      entityType: "corporation",
      invoiceRegistrationNumber: "T1234567890123",
      issueQualifiedInvoice: true,
      licenseType: "minpaku",
      licenseNumber: "M190059704",
      address: "山梨県南都留郡山中湖村平野（番地は登録後に表示されます）",
      addressEn: "Hirano, Yamanakako, Minamitsuru-gun, Yamanashi (house number to be added by the owner)",
      // 周辺の目安（正確な位置は公開しない）
      latitude: 35.42,
      longitude: 138.91,
      maxGuests: 7,
      bedrooms: 3,
      beds: 5,
      bathrooms: 2,
      checkInTime: "15:00",
      checkOutTime: "10:00",
      baseCleaningFee: 22000,
      directRateMultiplier: 0.95,
      fallbackWeekdayPrice: 58000,
      fallbackWeekendPrice: 78000,
      minNightsDefault: 1,
      lodgingTaxPerPersonNight: 0,
      consumptionTaxMode: "inclusive",
      cancellationPolicy: DEFAULT_CANCELLATION_POLICY,
      // 掲載情報で確認できた設備のみ
      amenities: [
        "fuji_view", "oled_lighting", "balcony", "tv", "wifi",
        "kitchen", "gas_hob", "oven", "microwave", "toaster", "fridge", "dishwasher", "rice_cooker", "kettle", "coffee", "cookware", "tableware",
        "premium_mattress", "bed_linen", "blackout", "wardrobe",
        "bathtub", "shower_room", "double_basin", "toiletries", "towels", "hair_dryer", "bidet",
        "washer", "iron", "drying_rack",
        "aircon", "heating",
        "parking", "self_checkin",
        "fire_alarm", "extinguisher", "cameras",
      ],
      featureTagsJa: ["全室富士山ビュー", "全館有機EL照明", "一棟貸切", "最大7名", "無料駐車場5台"],
      featureTagsEn: ["Mt. Fuji from every room", "OLED lighting throughout", "Whole-house rental", "Up to 7 guests", "Free parking for 5 cars"],
      houseRulesJa: FUJI_HOUSE_RULES_JA,
      houseRulesEn: FUJI_HOUSE_RULES_EN,
      checkinGuideJa:
        "玄関はスマートロックです。チェックイン当日になると、このページに暗証番号（PIN）が表示されます。15:00以降に暗証番号を入力してご入室ください。敷地内に無料駐車場が5台分ございます。",
      checkinGuideEn:
        "The front door has a smart lock. Your PIN appears on this page on the day you arrive; enter it at the door from 15:00. There is free parking on site for 5 cars.",
      accessJa:
        "山中湖インターチェンジから車で約15分。新宿からは、高速バスで「山中湖平野」まで約2時間20分です。",
      accessEn:
        "About 15 minutes by car from the Yamanakako interchange, or about 2 hours 20 minutes by highway bus from Shinjuku to Yamanakako Hirano.",
      studioInfoJa:
        "全室から望む富士山と、有機ELのやわらかく均一な光。広告・カタログ・MV・ドラマなど、スチールとムービーの撮影にご利用いただけます。宿泊を伴う撮影は、予約時のご利用目的で「写真・映像の撮影」をお選びください。日帰りの撮影は、お問い合わせください。",
      studioInfoEn:
        "Mt. Fuji in every room, and soft, even OLED light. Shoot stills or film here, from advertising and catalogues to music videos and drama. For an overnight shoot, choose “Photo or film shoot” when you book. For a day shoot, write to us.",
      showroomInfoJa:
        "館内の有機EL照明を、実際の住まいのなかでご覧いただけます。照明メーカーや設計事務所の方、これから家を建てる方のご見学を承ります。ご希望の日時をお知らせください。",
      showroomInfoEn:
        "See OLED lighting at work in a real home. We welcome lighting manufacturers, design firms and anyone planning a house of their own. Write to us with a date that suits you.",
      syncProvider: "mock",
      externalPropertyId: "mock:52000:22000",
      isPublished: true,
      isSample: false,
      sortOrder: 1,
    },
    media: GALLERY_ORDER.map((key) => ({
      url: photoUrl(key),
      category: PHOTOS[key].category,
      isHero: HERO_PHOTOS.includes(key),
      altJa: PHOTOS[key].ja,
      altEn: PHOTOS[key].en,
    })),
    addons: [
      {
        key: "early",
        nameJa: "アーリーチェックイン（13:00〜）",
        nameEn: "Early check-in (from 13:00)",
        descriptionJa: "前日の予約状況により確定後にご案内します",
        descriptionEn: "Confirmed after booking depending on the previous night",
        price: 11000,
        pricingType: "per_stay",
        purposes: ["stay", "studio"],
      },
      {
        key: "late",
        nameJa: "レイトチェックアウト（〜13:00）",
        nameEn: "Late check-out (until 13:00)",
        descriptionJa: "ゆっくりとした朝をお過ごしいただけます",
        descriptionEn: "Enjoy a slow morning",
        price: 11000,
        pricingType: "per_stay",
        purposes: ["stay", "studio"],
      },
      {
        key: "breakfast",
        nameJa: "朝食バスケット",
        nameEn: "Breakfast basket",
        descriptionJa: "地元ベーカリーのパンと山梨の果物",
        descriptionEn: "Local bakery bread and Yamanashi fruit",
        price: 3300,
        pricingType: "per_guest",
        purposes: ["stay"],
      },
      {
        key: "shoot",
        nameJa: "商用撮影利用料",
        nameEn: "Commercial shoot fee",
        descriptionJa: "スチール・ムービー撮影（1時間単位、撮影内容は事前確認あり）",
        descriptionEn: "Stills / film shoot, per hour (content reviewed in advance)",
        price: 22000,
        pricingType: "per_unit",
        unitLabelJa: "時間",
        unitLabelEn: "hours",
        maxQuantity: 12,
        purposes: ["studio"],
      },
      {
        // 物件にBBQ設備はないため初期状態は停止中。機材を用意できる場合に管理画面から公開してください
        key: "bbq",
        nameJa: "BBQ機材セット",
        nameEn: "BBQ grill set",
        descriptionJa: "グリル・炭・着火剤・トング・網を準備します",
        descriptionEn: "Grill, charcoal, starter, tongs and grate prepared for you",
        price: 8800,
        pricingType: "per_stay",
        purposes: ["stay", "studio"],
        isActive: false,
      },
    ],
  },
];
