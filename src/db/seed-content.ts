/**
 * 初期データ。管理画面から自由に編集・差し替えできます。
 * LUMINA FUJI は Airbnb 掲載内容と物件写真（/public/photos/lumina-fuji）に基づきます。
 * LUMINA FOREST はマルチ物件構成を示すサンプルで、画像は /public/placeholders のイメージです。
 */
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

const FUJI_PHOTO = (name: string) => `/photos/lumina-fuji/${name}.jpg`;

export const SEED_PROPERTIES: SeedProperty[] = [
  {
    property: {
      id: "prop_lumina_fuji",
      slug: "lumina-fuji",
      name: "LUMINA FUJI",
      taglineJa: "全室に富士を、灯りに太陽を。",
      taglineEn: "Mt. Fuji from every room. Light as gentle as the sun.",
      descriptionJa:
        "山中湖・平野エリアの静かな森に佇む、2,000㎡の敷地の一棟貸切ヴィラ。リビングやダイニングはもちろん、すべての部屋から正面に富士山を望みます。朝日に染まる赤富士から夕暮れのシルエットまで、時間とともに表情を変える景色をお楽しみください。館内には太陽光に近い次世代の有機EL照明を全館採用。ブルーライトを抑えたやさしい光が、旅先でのくつろぎと心地よい眠りを支えます。最大7名まで、2LDK＋和室を完全貸切でご利用いただけます。",
      descriptionEn:
        "A whole-house private villa on a 2,000㎡ plot in the quiet woods of Hirano, Lake Yamanaka. Mt. Fuji stands directly ahead from every room, not just the living and dining spaces. From the red glow of sunrise to its silhouette at dusk, the mountain changes with every hour. The whole house is lit with next-generation OLED lighting: a soft, sun-like light with reduced blue light that helps you unwind and sleep well. Up to 7 guests, with two bedrooms, a Japanese-style room and an open living, dining and kitchen all to yourselves.",
      locationJa: "山梨県・山中湖村",
      locationEn: "Lake Yamanaka, Yamanashi",
      entityName: "LUMINA合同会社（サンプル）",
      entityType: "corporation",
      invoiceRegistrationNumber: "T1234567890123",
      issueQualifiedInvoice: true,
      licenseType: "minpaku",
      licenseNumber: "M190059704",
      address: "山梨県南都留郡山中湖村平野（詳細住所はご予約確定後にご案内します）",
      addressEn: "Hirano, Yamanakako, Minamitsuru-gun, Yamanashi (exact address shared after booking)",
      // 周辺の目安（正確な位置は公開しない）
      latitude: 35.42,
      longitude: 138.91,
      maxGuests: 7,
      bedrooms: 3,
      beds: 5,
      bathrooms: 2,
      checkInTime: "15:00",
      checkOutTime: "11:00",
      baseCleaningFee: 22000,
      directRateMultiplier: 0.95,
      fallbackWeekdayPrice: 58000,
      fallbackWeekendPrice: 78000,
      minNightsDefault: 1,
      lodgingTaxPerPersonNight: 200,
      consumptionTaxMode: "inclusive",
      cancellationPolicy: DEFAULT_CANCELLATION_POLICY,
      amenities: [
        "fuji_view",
        "oled_lighting",
        "premium_mattress",
        "wifi",
        "kitchen",
        "dishwasher",
        "coffee",
        "tv",
        "washer",
        "aircon",
        "bathtub",
        "parking",
        "lake_access",
        "self_checkin",
      ],
      featureTagsJa: ["全室富士山ビュー", "全館有機EL照明", "一棟貸切", "最大7名", "無料駐車場5台"],
      featureTagsEn: ["Mt. Fuji from every room", "OLED lighting throughout", "Whole-house rental", "Up to 7 guests", "Free parking for 5 cars"],
      houseRulesJa: FUJI_HOUSE_RULES_JA,
      houseRulesEn: FUJI_HOUSE_RULES_EN,
      checkinGuideJa:
        "玄関はスマートロックです。チェックイン当日の0:00から、このページに暗証番号（PIN）が表示されます。15:00以降に暗証番号を入力してご入室ください。敷地内に無料駐車場が5台分ございます。",
      checkinGuideEn:
        "The front door has a smart lock. Your PIN appears on this page from 0:00 on your arrival day; enter it at the door after 15:00. Free on-site parking is available for 5 cars.",
      accessJa:
        "山中湖ICより車で約15分。平野の浜、石割神社、忍野八海、富士急ハイランドなどの人気スポットへも好アクセスです。",
      accessEn:
        "About 15 minutes by car from Yamanakako IC. Hirano Beach, Ishiwari Shrine, Oshino Hakkai and Fuji-Q Highland are all within easy reach.",
      studioInfoJa:
        "全室から望む富士山と、有機EL照明がつくるやわらかな光。広告・カタログ・MV・ドラマなどのスチール／ムービー撮影にご利用いただけます。宿泊を伴うロケは予約フローで「撮影・ロケ」を選択、日帰りの撮影はお問い合わせください。",
      studioInfoEn:
        "Mt. Fuji from every room and the soft glow of OLED lighting. Available for commercial stills and film: ads, catalogues, music videos and drama. Choose “Photo & Film” in the booking flow for shoots with an overnight stay, or contact us for day-use shoots.",
      showroomInfoJa:
        "全館に採用した有機EL照明を、実際の住空間で体感いただける見学プラン（約60分）です。照明メーカー・設計事務所・施主様向けに、昼と夜で異なる光の表情をご案内します。ご希望の日時をお問い合わせください。",
      showroomInfoEn:
        "A 60-minute tour of the OLED lighting used throughout the house, experienced in a real home. For lighting manufacturers, design firms and homeowners: see how the light changes from day to night. Send us your preferred date.",
      syncProvider: "mock",
      externalPropertyId: "mock:52000:22000",
      isPublished: true,
      isSample: false,
      sortOrder: 1,
    },
    media: [
      { url: FUJI_PHOTO("living-fuji"), category: "living", isHero: true, altJa: "リビングの大開口から望む富士山", altEn: "Mt. Fuji framed by the living room's full-height glass" },
      { url: FUJI_PHOTO("exterior-dusk"), category: "exterior", isHero: true, altJa: "夕暮れに灯る外観", altEn: "The villa at dusk, lit from within" },
      { url: FUJI_PHOTO("dining-table-fuji"), category: "dining", altJa: "テーブル越しに望む富士山", altEn: "Mt. Fuji beyond the dining table" },
      { url: FUJI_PHOTO("living-room"), category: "living", altJa: "開放感のあるリビング", altEn: "The open-plan living room" },
      { url: FUJI_PHOTO("oled-wall-light"), category: "lighting", altJa: "有機EL照明のブラケットライト", altEn: "OLED wall lights" },
      { url: FUJI_PHOTO("dining-room"), category: "dining", altJa: "富士山を望むダイニング", altEn: "Dining room facing Mt. Fuji" },
      { url: FUJI_PHOTO("living-fuji-2"), category: "living", altJa: "富士山を望むリビング", altEn: "Living room facing Mt. Fuji" },
      { url: FUJI_PHOTO("oled-ceiling"), category: "lighting", altJa: "木ルーバー天井と有機EL照明", altEn: "Timber louvre ceiling with OLED lighting" },
      { url: FUJI_PHOTO("kitchen"), category: "dining", altJa: "アイランドキッチン", altEn: "Island kitchen" },
      { url: FUJI_PHOTO("glass-fuji"), category: "view", altJa: "グラス越しの富士山", altEn: "Mt. Fuji through a wine glass" },
      { url: FUJI_PHOTO("bedroom-1"), category: "bedroom", altJa: "寝室1（シングル2・セミダブル1）", altEn: "Bedroom 1 (2 singles, 1 semi-double)" },
      { url: FUJI_PHOTO("bedroom-1-fuji"), category: "bedroom", altJa: "ベッドから望む富士山", altEn: "Mt. Fuji from the bed" },
      { url: FUJI_PHOTO("bedroom-2"), category: "bedroom", altJa: "寝室2（シングル2）", altEn: "Bedroom 2 (2 singles)" },
      { url: FUJI_PHOTO("bedroom-3"), category: "bedroom", altJa: "寝室3（床置きマットレス2）", altEn: "Bedroom 3 (2 floor mattresses)" },
      { url: FUJI_PHOTO("bath-vanity"), category: "bath", altJa: "ゆったりとした洗面台", altEn: "Spacious vanity" },
      { url: FUJI_PHOTO("bath-tub"), category: "bath", altJa: "浴槽付きのバスルーム", altEn: "Bathroom with a bathtub" },
      { url: FUJI_PHOTO("entrance-fuji"), category: "view", altJa: "玄関から望む富士山", altEn: "Mt. Fuji framed from the entrance" },
      { url: FUJI_PHOTO("balcony-fuji"), category: "view", altJa: "バルコニーから望む富士山", altEn: "Mt. Fuji from the balcony" },
      { url: FUJI_PHOTO("dusk-fuji"), category: "view", altJa: "夕暮れの富士山", altEn: "Mt. Fuji at dusk" },
      { url: FUJI_PHOTO("diamond-fuji"), category: "view", altJa: "山頂に陽が沈むダイヤモンド富士", altEn: "Diamond Fuji: the sun setting on the summit" },
      { url: FUJI_PHOTO("sunset-fuji"), category: "view", altJa: "夕焼けに染まる富士山", altEn: "Mt. Fuji against a blazing sunset" },
      { url: FUJI_PHOTO("exterior-day"), category: "exterior", altJa: "2,000㎡の敷地に建つ外観", altEn: "The villa on its 2,000㎡ plot" },
      { url: FUJI_PHOTO("exterior-fuji"), category: "exterior", altJa: "富士山と外観", altEn: "The villa with Mt. Fuji" },
      { url: FUJI_PHOTO("sign"), category: "exterior", altJa: "エントランスのサイン", altEn: "Entrance sign" },
    ],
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
  {
    property: {
      id: "prop_lumina_forest",
      slug: "lumina-forest",
      name: "LUMINA FOREST",
      taglineJa: "森の静けさと、灯りのための家。",
      taglineEn: "A house for forest silence and quiet light.",
      descriptionJa:
        "八ヶ岳の森に開かれた、サウナ付きの一棟貸しヴィラ（サンプル物件）。木漏れ日と星空、薪ストーブの炎。新規開業物件を同じブランドで管理・販売できるマルチ物件構成のデモンストレーションです。",
      descriptionEn:
        "A whole-house villa with a private sauna, opening onto the Yatsugatake forest (sample property). Dappled light, starry skies and a wood stove — a demonstration of how new villas join the same brand platform.",
      locationJa: "長野県・八ヶ岳（サンプル）",
      locationEn: "Yatsugatake, Nagano (sample)",
      entityName: "LUMINA合同会社（サンプル）",
      entityType: "corporation",
      invoiceRegistrationNumber: "T1234567890123",
      issueQualifiedInvoice: true,
      licenseType: "ryokan",
      licenseNumber: "長野県指令〇〇第000号（サンプル）",
      address: "長野県諏訪郡（サンプル住所）",
      addressEn: "Suwa-gun, Nagano (sample address)",
      latitude: 35.9581,
      longitude: 138.3667,
      maxGuests: 6,
      bedrooms: 2,
      beds: 4,
      bathrooms: 1,
      checkInTime: "15:00",
      checkOutTime: "10:00",
      baseCleaningFee: 16500,
      directRateMultiplier: 1,
      fallbackWeekdayPrice: 42000,
      fallbackWeekendPrice: 56000,
      minNightsDefault: 1,
      lodgingTaxPerPersonNight: 0,
      consumptionTaxMode: "inclusive",
      cancellationPolicy: {
        rules: [
          { daysBefore: 14, refundPercent: 100 },
          { daysBefore: 7, refundPercent: 50 },
          { daysBefore: 0, refundPercent: 0 },
        ],
        refundCleaningFee: true,
        refundLodgingTax: true,
      },
      amenities: ["sauna", "wifi", "kitchen", "fireplace", "parking", "washer", "floor_heating", "self_checkin"],
      featureTagsJa: ["森のヴィラ", "プライベートサウナ", "星空デッキ", "薪ストーブ"],
      featureTagsEn: ["Forest villa", "Private sauna", "Stargazing deck", "Wood stove"],
      houseRulesJa: "最終チェックインは19:00です\n最大宿泊人数は6名です\n室内は全面禁煙です\nサウナのご利用は22:00までです",
      houseRulesEn: "Latest check-in is 19:00\nMaximum 6 guests\nNo smoking indoors\nSauna available until 22:00",
      checkinGuideJa: "チェックイン当日にこのページへ暗証番号が表示されます。",
      checkinGuideEn: "Your door PIN appears on this page on your arrival day.",
      accessJa: "中央自動車道「諏訪南IC」より車で約20分（サンプル）。",
      accessEn: "About 20 minutes by car from Suwa-minami IC (sample).",
      studioInfoJa: "森とサウナを生かした撮影にご利用いただけます。お問い合わせください。",
      studioInfoEn: "Available for shoots in the forest and sauna setting. Please contact us.",
      showroomInfoJa: "現在ショールーム体験は LUMINA FUJI のみで承っています。",
      showroomInfoEn: "Showroom tours are currently offered at LUMINA FUJI only.",
      syncProvider: "mock",
      externalPropertyId: "mock:40000:16500",
      isPublished: true,
      isSample: true,
      sortOrder: 2,
    },
    media: [
      { url: "/placeholders/forest-day.jpg", category: "exterior", isHero: true, altJa: "森に佇む外観", altEn: "Exterior in the forest" },
      { url: "/placeholders/forest-night.jpg", category: "exterior", isHero: true, altJa: "星空と灯り", altEn: "Starry night and warm light" },
      { url: "/placeholders/sauna.jpg", category: "bbq", altJa: "バレルサウナ", altEn: "Barrel sauna" },
      { url: "/placeholders/living.jpg", category: "living", altJa: "リビング", altEn: "Living room" },
      { url: "/placeholders/bedroom.jpg", category: "bedroom", altJa: "ベッドルーム", altEn: "Bedroom" },
    ],
    addons: [
      {
        key: "sauna-towel",
        nameJa: "サウナ・アロマセット",
        nameEn: "Sauna & aroma set",
        descriptionJa: "ロウリュ用アロマとサウナハット",
        descriptionEn: "Löyly aroma and sauna hats",
        price: 2200,
        pricingType: "per_stay",
        purposes: ["stay"],
      },
      {
        key: "firewood",
        nameJa: "薪ストーブ用の薪",
        nameEn: "Firewood for the stove",
        descriptionJa: "一晩分の薪をご用意します",
        descriptionEn: "Firewood for one evening",
        price: 2750,
        pricingType: "per_night",
        purposes: ["stay"],
      },
    ],
  },
];
