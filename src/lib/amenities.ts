/** 設備・アメニティのキーと表示名 */
export const AMENITIES: Record<string, { ja: string; en: string }> = {
  fuji_view: { ja: "富士山ビュー", en: "Mt. Fuji view" },
  oled_lighting: { ja: "全館有機EL照明", en: "OLED lighting throughout" },
  premium_mattress: { ja: "全ベッド2層ポケットコイル", en: "Dual-layer pocket-coil mattresses" },
  wifi: { ja: "高速Wi-Fi", en: "Fast Wi-Fi" },
  kitchen: { ja: "フルキッチン", en: "Full kitchen" },
  dishwasher: { ja: "食器洗い乾燥機", en: "Dishwasher" },
  bbq: { ja: "BBQ設備", en: "BBQ grill" },
  fireplace: { ja: "暖炉・薪ストーブ", en: "Fireplace / wood stove" },
  parking: { ja: "無料駐車場", en: "Free parking" },
  lake_access: { ja: "湖まで徒歩圏内", en: "Walk to the lake" },
  washer: { ja: "洗濯機・乾燥機", en: "Washer & dryer" },
  aircon: { ja: "エアコン", en: "Air conditioning" },
  floor_heating: { ja: "床暖房", en: "Floor heating" },
  projector: { ja: "プロジェクター", en: "Projector" },
  workspace: { ja: "ワークスペース", en: "Workspace" },
  self_checkin: { ja: "スマートロック・セルフチェックイン", en: "Smart lock self check-in" },
  sauna: { ja: "プライベートサウナ", en: "Private sauna" },
  tv: { ja: "テレビ", en: "TV" },
  coffee: { ja: "コーヒーメーカー", en: "Coffee maker" },
  baby: { ja: "ベビー用品", en: "Baby essentials" },
  pets: { ja: "ペット可", en: "Pets allowed" },
  bath: { ja: "ビューバス", en: "View bath" },
  bathtub: { ja: "浴槽付きバスルーム", en: "Bathtub" },
};

export const AMENITY_KEYS = Object.keys(AMENITIES);

export function amenityLabel(key: string, locale: string): string {
  const entry = AMENITIES[key];
  if (!entry) return key;
  return locale === "ja" ? entry.ja : entry.en;
}
