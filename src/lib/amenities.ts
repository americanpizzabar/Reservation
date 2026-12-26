/** 設備・アメニティのキー、表示グループ、表示名（管理画面でオン・オフを切り替える） */
export const AMENITY_GROUPS = ["living", "kitchen", "sleep", "bath", "laundry", "comfort", "arrival", "safety"] as const;
export type AmenityGroup = (typeof AMENITY_GROUPS)[number];

export const AMENITIES: Record<string, { group: AmenityGroup; ja: string; en: string }> = {
  fuji_view: { group: "living", ja: "富士山ビュー", en: "Mt. Fuji view" },
  oled_lighting: { group: "living", ja: "全館有機EL照明", en: "OLED lighting throughout" },
  balcony: { group: "living", ja: "富士山を望むバルコニー", en: "Balcony facing Mt. Fuji" },
  tv: { group: "living", ja: "大画面テレビ・サウンドバー", en: "Large TV with soundbar" },
  wifi: { group: "living", ja: "光回線Wi-Fi", en: "Fibre Wi-Fi" },
  projector: { group: "living", ja: "プロジェクター", en: "Projector" },
  fireplace: { group: "living", ja: "暖炉・薪ストーブ", en: "Fireplace / wood stove" },
  workspace: { group: "living", ja: "ワークスペース", en: "Workspace" },

  kitchen: { group: "kitchen", ja: "アイランドキッチン", en: "Island kitchen" },
  gas_hob: { group: "kitchen", ja: "4口ガスコンロ", en: "Four-burner gas hob" },
  oven: { group: "kitchen", ja: "オーブン", en: "Oven" },
  microwave: { group: "kitchen", ja: "電子レンジ", en: "Microwave" },
  toaster: { group: "kitchen", ja: "トースター", en: "Toaster" },
  fridge: { group: "kitchen", ja: "冷蔵庫・冷凍庫", en: "Fridge and freezer" },
  dishwasher: { group: "kitchen", ja: "食洗機", en: "Dishwasher" },
  rice_cooker: { group: "kitchen", ja: "炊飯器", en: "Rice cooker" },
  kettle: { group: "kitchen", ja: "ケトル", en: "Kettle" },
  coffee: { group: "kitchen", ja: "コーヒーメーカー・コーヒー", en: "Coffee maker and coffee" },
  cookware: { group: "kitchen", ja: "鍋・フライパン・油・塩・こしょう", en: "Pots, pans, oil, salt and pepper" },
  tableware: { group: "kitchen", ja: "食器・カトラリー・ワイングラス", en: "Plates, cutlery and wine glasses" },
  bbq: { group: "kitchen", ja: "BBQ設備", en: "Barbecue grill" },

  premium_mattress: { group: "sleep", ja: "全ベッド2層ポケットコイル", en: "Dual-layer pocket-coil mattresses" },
  bed_linen: { group: "sleep", ja: "シーツ・寝具", en: "Bed linen" },
  blackout: { group: "sleep", ja: "遮光カーテン", en: "Blackout curtains" },
  wardrobe: { group: "sleep", ja: "衣類収納・ハンガー", en: "Wardrobe and hangers" },

  bathtub: { group: "bath", ja: "浴槽付きバスルーム", en: "Bathroom with bathtub" },
  shower_room: { group: "bath", ja: "2階シャワールーム", en: "Second-floor shower room" },
  double_basin: { group: "bath", ja: "2ボウルの洗面台", en: "Double basins" },
  toiletries: { group: "bath", ja: "シャンプー・コンディショナー・ボディソープ", en: "Shampoo, conditioner and body soap" },
  towels: { group: "bath", ja: "タオル", en: "Towels" },
  hair_dryer: { group: "bath", ja: "ヘアドライヤー", en: "Hair dryer" },
  bidet: { group: "bath", ja: "温水洗浄便座（各階）", en: "Bidet toilets on both floors" },
  bath: { group: "bath", ja: "ビューバス", en: "View bath" },
  sauna: { group: "bath", ja: "プライベートサウナ", en: "Private sauna" },

  washer: { group: "laundry", ja: "洗濯機・乾燥機", en: "Washer and dryer" },
  iron: { group: "laundry", ja: "アイロン", en: "Iron" },
  drying_rack: { group: "laundry", ja: "室内物干し", en: "Drying rack" },

  aircon: { group: "comfort", ja: "エアコン", en: "Air conditioning" },
  heating: { group: "comfort", ja: "暖房", en: "Heating" },
  floor_heating: { group: "comfort", ja: "床暖房", en: "Floor heating" },
  baby: { group: "comfort", ja: "ベビー用品", en: "Baby essentials" },
  pets: { group: "comfort", ja: "ペット可", en: "Pets allowed" },

  parking: { group: "arrival", ja: "敷地内無料駐車場", en: "Free on-site parking" },
  self_checkin: { group: "arrival", ja: "スマートロック・セルフチェックイン", en: "Self check-in with a smart lock" },
  lake_access: { group: "arrival", ja: "湖まで徒歩圏内", en: "Walk to the lake" },

  fire_alarm: { group: "safety", ja: "火災報知器", en: "Fire alarm" },
  extinguisher: { group: "safety", ja: "消火器", en: "Fire extinguisher" },
  cameras: { group: "safety", ja: "屋外・玄関の防犯カメラ", en: "Security cameras outside and at the entrance" },
};

export const AMENITY_KEYS = Object.keys(AMENITIES);

export function amenityLabel(key: string, locale: string): string {
  const entry = AMENITIES[key];
  if (!entry) return key;
  return locale === "ja" ? entry.ja : entry.en;
}

/** 登録済みの設備をグループごとにまとめる（空のグループは返さない） */
export function groupAmenities(keys: string[]): { group: AmenityGroup; keys: string[] }[] {
  return AMENITY_GROUPS.map((group) => ({
    group,
    keys: AMENITY_KEYS.filter((k) => AMENITIES[k].group === group && keys.includes(k)),
  })).filter((g) => g.keys.length > 0);
}
