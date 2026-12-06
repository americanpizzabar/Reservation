/**
 * 初期データ（サンプル）。管理画面から自由に編集・差し替えできます。
 * 画像は /public/placeholders のイメージイラストです。実際の写真に差し替えてください。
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
};

export type SeedProperty = {
  property: Omit<NewProperty, "icalExportToken"> & { id: string };
  media: SeedMedia[];
  addons: SeedAddon[];
};

const FUJI_HOUSE_RULES_JA = `チェックイン 15:00〜20:00／チェックアウト 11:00
最大宿泊人数は8名（乳幼児を含む）です
室内は全面禁煙です（屋外の指定場所のみ喫煙可）
22:00以降の屋外での会話・BBQはお控えください
パーティー・イベント目的のご利用はお断りしております
ペットの同伴はご遠慮ください
ゴミは分別のうえ、指定の場所にお出しください`;

const FUJI_HOUSE_RULES_EN = `Check-in 15:00–20:00 / Check-out 11:00
Maximum 8 guests (including infants)
No smoking indoors (designated outdoor area only)
Please keep outdoor areas quiet after 22:00 (no BBQ after 22:00)
Parties and events are not permitted
Pets are not allowed
Please separate garbage and leave it at the designated place`;

export const SEED_PROPERTIES: SeedProperty[] = [
  {
    property: {
      id: "prop_lumina_fuji",
      slug: "lumina-fuji",
      name: "LUMINA FUJI",
      taglineJa: "光が建築になり、富士が借景になる。",
      taglineEn: "Where light becomes architecture, and Fuji becomes the view.",
      descriptionJa:
        "富士山を正面に望む高台に佇む、一棟貸しのプライベートヴィラ。建築家と照明デザイナーが手がけた空間は、朝は大開口いっぱいに富士の稜線を映し、夜は幾層にも重なる間接照明と暖炉の灯りが静かに包み込みます。ご家族やご友人と、景色と光を独り占めする滞在を。",
      descriptionEn:
        "A private, whole-house villa on a hillside facing Mt. Fuji. Designed by an architect and a lighting designer, the house frames the mountain ridge through full-height glass by day, and wraps you in layered indirect light and firelight by night. The view and the light are yours alone.",
      locationJa: "山梨県・富士山麓",
      locationEn: "Mt. Fuji area, Yamanashi",
      entityName: "LUMINA合同会社（サンプル）",
      entityType: "corporation",
      invoiceRegistrationNumber: "T1234567890123",
      issueQualifiedInvoice: true,
      licenseType: "minpaku",
      licenseNumber: "M190000000（サンプル）",
      address: "山梨県南都留郡富士河口湖町（詳細住所はご予約確定後にご案内します）",
      addressEn: "Fujikawaguchiko, Minamitsuru-gun, Yamanashi (exact address shared after booking)",
      latitude: 35.5134,
      longitude: 138.7547,
      maxGuests: 8,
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
        "wifi",
        "kitchen",
        "bbq",
        "fireplace",
        "parking",
        "washer",
        "aircon",
        "floor_heating",
        "projector",
        "workspace",
        "self_checkin",
      ],
      featureTagsJa: ["富士山ビュー", "建築家設計", "照明デザイン", "BBQテラス", "暖炉"],
      featureTagsEn: ["Mt. Fuji view", "Architect-designed", "Lighting design", "BBQ terrace", "Fireplace"],
      houseRulesJa: FUJI_HOUSE_RULES_JA,
      houseRulesEn: FUJI_HOUSE_RULES_EN,
      checkinGuideJa:
        "チェックイン当日の0:00から、このページに玄関スマートロックの暗証番号（PIN）が表示されます。15:00以降に暗証番号を入力してご入室ください。駐車場は建物前に3台分ございます。",
      checkinGuideEn:
        "Your smart-lock PIN appears on this page from 0:00 on your arrival day. Enter it at the front door after 15:00. Parking for 3 cars is available in front of the house.",
      accessJa: "中央自動車道「河口湖IC」より車で約15分。富士急行線「河口湖駅」よりタクシーで約10分。",
      accessEn: "About 15 minutes by car from Kawaguchiko IC (Chuo Expressway), or 10 minutes by taxi from Kawaguchiko Station.",
      studioInfoJa:
        "建築・照明・富士山の景観を生かした商用撮影（スチール／ムービー）にご利用いただけます。広告・カタログ・MV・ドラマなどの実績に対応。宿泊とセットのロケ利用は予約フローで「撮影・ロケ」を選択、日帰りの撮影はお問い合わせください。",
      studioInfoEn:
        "Available for commercial stills and film shoots that make use of the architecture, lighting and Mt. Fuji views — ads, catalogs, music videos and drama. Choose “Photo & Film” in the booking flow for shoots with an overnight stay, or contact us for day-use shoots.",
      showroomInfoJa:
        "照明メーカー・設計事務所・施主様向けに、建築照明の体験見学（約60分）を承っています。昼と夜で表情を変える光の演出を実空間でご体感ください。ご希望の日時をお問い合わせください。",
      showroomInfoEn:
        "We offer 60-minute architectural lighting tours for lighting manufacturers, design firms and homeowners. Experience how the light transforms the space from day to night. Send us your preferred date.",
      syncProvider: "mock",
      externalPropertyId: "mock:52000:22000",
      isPublished: true,
      isSample: false,
      sortOrder: 1,
    },
    media: [
      { url: "/placeholders/fuji-day.svg", category: "exterior", isHero: true, altJa: "富士山を望む外観（日中）", altEn: "Exterior facing Mt. Fuji by day" },
      { url: "/placeholders/fuji-night.svg", category: "exterior", isHero: true, altJa: "夜の照明に浮かぶ外観", altEn: "The villa glowing at night" },
      { url: "/placeholders/living.svg", category: "living", altJa: "間接照明のリビング", altEn: "Living room with indirect lighting" },
      { url: "/placeholders/facade.svg", category: "exterior", altJa: "ライン照明のファサード", altEn: "Facade with linear lighting" },
      { url: "/placeholders/bedroom.svg", category: "bedroom", altJa: "ベッドルーム", altEn: "Bedroom" },
      { url: "/placeholders/bbq.svg", category: "bbq", altJa: "BBQテラスと焚き火", altEn: "BBQ terrace and fire pit" },
      { url: "/placeholders/view.svg", category: "view", altJa: "大開口から望む富士山", altEn: "Mt. Fuji through the panoramic window" },
    ],
    addons: [
      {
        key: "bbq",
        nameJa: "BBQ機材セット",
        nameEn: "BBQ grill set",
        descriptionJa: "グリル・炭・着火剤・トング・網を準備します",
        descriptionEn: "Grill, charcoal, starter, tongs and grate prepared for you",
        price: 8800,
        pricingType: "per_stay",
        purposes: ["stay", "studio"],
      },
      {
        key: "firewood",
        nameJa: "焚き火・薪セット",
        nameEn: "Fire pit & firewood",
        descriptionJa: "テラスの焚き火台と薪（約2時間分）",
        descriptionEn: "Terrace fire pit and firewood (about 2 hours)",
        price: 3300,
        pricingType: "per_stay",
        purposes: ["stay"],
      },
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
      houseRulesJa: "チェックイン 15:00〜19:00／チェックアウト 10:00\n最大宿泊人数は6名です\n室内は全面禁煙です\nサウナのご利用は22:00までです",
      houseRulesEn: "Check-in 15:00–19:00 / Check-out 10:00\nMaximum 6 guests\nNo smoking indoors\nSauna available until 22:00",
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
      { url: "/placeholders/forest-day.svg", category: "exterior", isHero: true, altJa: "森に佇む外観", altEn: "Exterior in the forest" },
      { url: "/placeholders/forest-night.svg", category: "exterior", isHero: true, altJa: "星空と灯り", altEn: "Starry night and warm light" },
      { url: "/placeholders/sauna.svg", category: "bbq", altJa: "バレルサウナ", altEn: "Barrel sauna" },
      { url: "/placeholders/living.svg", category: "living", altJa: "リビング", altEn: "Living room" },
      { url: "/placeholders/bedroom.svg", category: "bedroom", altJa: "ベッドルーム", altEn: "Bedroom" },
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
