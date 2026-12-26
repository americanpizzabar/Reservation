/**
 * LUMINA FUJI の写真台帳（public/photos/lumina-fuji）。
 *  - 各ページの演出用の写真はここのキーで指定する
 *  - 初期データ（src/db/seed-content.ts）のギャラリーもこの台帳から作る
 *  - 代替テキストは写っているものだけを書く
 */
import type { MediaCategory } from "@/db/schema";

type PhotoRecord = { w: number; h: number; category: MediaCategory; en: string; ja: string };

const L = { w: 2400, h: 1600 } as const;
const P = { w: 1600, h: 2399 } as const;

export const PHOTOS = {
  // 眺望
  "diamond-fuji": { ...L, category: "view", en: "Diamond Fuji: the sun setting on the summit", ja: "山頂に陽が沈むダイヤモンド富士" },
  "sunset-fuji": { w: 2400, h: 1800, category: "view", en: "Mt. Fuji against a burning sunset sky", ja: "燃えるような夕焼けと富士山" },
  "dusk-fuji": { ...L, category: "view", en: "Mt. Fuji at dusk, seen from the balcony", ja: "バルコニーから望む夕暮れの富士山" },
  "cap-cloud-fuji": { w: 2400, h: 945, category: "view", en: "Mt. Fuji wearing a cap cloud", ja: "笠雲をかぶった富士山" },
  "glass-fuji": { ...L, category: "view", en: "Mt. Fuji behind wine glasses", ja: "グラス越しの富士山" },
  "champagne-fuji": { ...P, category: "view", en: "Champagne glasses and Mt. Fuji", ja: "シャンパングラスと富士山" },
  "balcony-fuji": { ...L, category: "view", en: "Mt. Fuji from the balcony", ja: "バルコニーから望む富士山" },
  "hall-window-fuji": { ...L, category: "view", en: "Mt. Fuji framed by the hall window", ja: "玄関ホールの窓から望む富士山" },

  // リビング
  "living-fuji": { ...L, category: "living", en: "Mt. Fuji through the living room's full-height glass", ja: "リビングの大開口から望む富士山" },
  "living-fuji-2": { ...L, category: "living", en: "Sofas, a large TV and Mt. Fuji in the living room", ja: "ソファと大画面テレビ、富士山を望むリビング" },
  "living-sofa-fuji": { ...L, category: "living", en: "Mt. Fuji from the living room sofa", ja: "リビングのソファから望む富士山" },
  "living-room": { ...L, category: "living", en: "The living room under a sloping ceiling", ja: "勾配天井のリビング" },
  "living-wide": { ...L, category: "living", en: "Living and dining in one open room", ja: "ひと続きのリビングとダイニング" },
  "living-glass-wall": { ...L, category: "living", en: "The glass wall running from living to dining", ja: "リビングからダイニングへ続くガラスの壁" },

  // 照明
  "oled-diamond": { ...L, category: "lighting", en: "A diamond-shaped OLED wall lamp", ja: "ひし形の有機ELブラケットライト" },
  "oled-triangle": { w: 2400, h: 1599, category: "lighting", en: "Diamond and triangular OLED lamps glowing on the wall", ja: "壁に灯る、ひし形と三角形の有機EL照明" },
  "oled-bracket": { ...L, category: "lighting", en: "A triangular OLED wall lamp", ja: "三角形の有機ELブラケットライト" },
  "oled-wall-light": { ...L, category: "lighting", en: "OLED wall lamps by the kitchen", ja: "キッチン脇の有機ELブラケットライト" },
  "oled-ceiling": { ...L, category: "lighting", en: "OLED panels set into the timber louvre ceiling", ja: "木ルーバー天井に組み込まれた有機EL照明" },
  "hall-lamps": { ...L, category: "lighting", en: "Three OLED lamps and a round mirror in the front hall", ja: "玄関ホールの3灯の有機EL照明と丸鏡" },

  // キッチン・ダイニング
  "dining-table-fuji": { ...L, category: "dining", en: "Mt. Fuji beyond the dining table", ja: "食卓の向こうに望む富士山" },
  "dining-room": { ...L, category: "dining", en: "The dining room facing Mt. Fuji", ja: "富士山を望むダイニング" },
  "dining-long-table": { ...L, category: "dining", en: "The long dining table beside the windows", ja: "窓辺に延びる長いダイニングテーブル" },
  "dining-kitchen": { ...L, category: "dining", en: "The dining table next to the island kitchen", ja: "アイランドキッチンに隣り合うダイニング" },
  "table-setting-portrait": { w: 1600, h: 2401, category: "dining", en: "The table set with flowers, glasses and dark plates", ja: "花とグラス、黒い皿を並べた食卓" },
  "table-setting": { ...L, category: "dining", en: "The table laid for dinner", ja: "ディナーの支度が整ったテーブル" },
  tableware: { ...L, category: "dining", en: "Bowls, plates and a glass teapot", ja: "椀と器、ガラスのティーポット" },
  matcha: { w: 1600, h: 1939, category: "dining", en: "A matcha bowl and bamboo whisk", ja: "抹茶碗と茶筅" },
  kitchen: { ...L, category: "dining", en: "The island kitchen beneath a timber louvre ceiling", ja: "木ルーバー天井のアイランドキッチン" },
  "kitchen-louvre": { ...L, category: "dining", en: "The kitchen island and dark stone-finish cabinets", ja: "キッチンのアイランドと石調の扉" },
  "kitchen-counter": { ...L, category: "dining", en: "The kitchen counter with hob, sink and dishwasher", ja: "コンロ・シンク・食洗機が並ぶカウンター" },
  "gas-hob": { ...L, category: "dining", en: "The four-burner gas hob", ja: "4口のガスコンロ" },
  coffee: { ...L, category: "dining", en: "The coffee maker and two mugs", ja: "コーヒーメーカーとマグカップ" },

  // 寝室
  "bedroom-1": { ...L, category: "bedroom", en: "Bedroom 1 with three beds", ja: "ベッドが3台並ぶ寝室1" },
  "bedroom-1-wide": { ...L, category: "bedroom", en: "Bedroom 1 and its terracotta wall", ja: "テラコッタ色の壁の寝室1" },
  "bedroom-1-fuji": { ...L, category: "bedroom", en: "Mt. Fuji from the bed in Bedroom 1", ja: "寝室1のベッドから望む富士山" },
  "bedroom-1-tv": { ...L, category: "bedroom", en: "Bedroom 1 with its TV and wardrobe", ja: "テレビとクローゼットのある寝室1" },
  "bedroom-2": { ...L, category: "bedroom", en: "Bedroom 2 with Mt. Fuji in the window", ja: "窓に富士山を望む寝室2" },
  "bedroom-2-fuji": { ...L, category: "bedroom", en: "Mt. Fuji from the bed in Bedroom 2", ja: "寝室2のベッドから望む富士山" },
  "bedroom-2-wide": { ...L, category: "bedroom", en: "Bedroom 2 and its deep blue wall", ja: "深い青の壁の寝室2" },
  "bedroom-3": { ...L, category: "bedroom", en: "Bedroom 3 with two floor mattresses", ja: "床置きマットレスを2枚敷いた寝室3" },
  "bedroom-3-day": { ...L, category: "bedroom", en: "Bedroom 3 before the mattresses are laid out", ja: "マットレスを敷く前の寝室3" },

  // バス・ランドリー
  "bath-tub": { ...L, category: "bath", en: "The bathroom with a black bathtub", ja: "黒い浴槽のバスルーム" },
  "bathtub-detail": { ...P, category: "bath", en: "Jets and a headrest in the bathtub", ja: "浴槽のジェットとヘッドレスト" },
  "vanity-mirror": { ...L, category: "bath", en: "Double basins under a lit mirror", ja: "照明付きの鏡と2つの洗面ボウル" },
  "bath-vanity": { ...L, category: "bath", en: "The powder room on the first floor", ja: "1階の洗面室" },
  "powder-room": { ...P, category: "bath", en: "The powder room with a tall window", ja: "縦長の窓がある洗面室" },
  "bath-2f": { ...L, category: "bath", en: "The second-floor washroom", ja: "2階の洗面室" },
  "shower-2f": { ...P, category: "bath", en: "The second-floor shower with an overhead shower head", ja: "オーバーヘッドシャワー付きの2階シャワールーム" },
  towels: { ...P, category: "bath", en: "Folded towels on a wooden shelf", ja: "木の棚に畳んだタオル" },
  "hair-dryer": { w: 2400, h: 1599, category: "bath", en: "The hair dryer and its pouch", ja: "ヘアドライヤーと収納ポーチ" },
  laundry: { ...P, category: "bath", en: "The washer and dryer", ja: "洗濯機と乾燥機" },

  // 外観・エントランス
  "exterior-dusk": { w: 2400, h: 1689, category: "exterior", en: "The entrance side of the house at dusk", ja: "夕暮れに灯る、玄関側の外観" },
  "exterior-lawn": { ...L, category: "exterior", en: "The house under a deep blue sky", ja: "深い青空の下の外観" },
  "exterior-day": { w: 2400, h: 1350, category: "exterior", en: "The house on its 2,000 m² plot", ja: "2,000㎡の敷地に建つ外観" },
  "exterior-fuji": { ...L, category: "exterior", en: "The house with Mt. Fuji behind it", ja: "富士山を背にした外観" },
  "balcony-glass": { ...L, category: "exterior", en: "Mt. Fuji reflected in the balcony windows", ja: "バルコニーの窓に映る富士山" },
  "balcony-wide": { ...L, category: "exterior", en: "The wide balcony with a glass balustrade", ja: "ガラスの手すりを巡らせた広いバルコニー" },
  approach: { ...L, category: "exterior", en: "The approach between stone and board-marked concrete", ja: "石壁と杉板模様のコンクリートに挟まれたアプローチ" },
  sign: { ...L, category: "exterior", en: "The slate sign at the entrance", ja: "玄関のスレートのサイン" },
  "smart-lock": { ...L, category: "exterior", en: "The keypad on the front door", ja: "玄関ドアのテンキー" },
  "entrance-fuji": { ...L, category: "exterior", en: "The front hall, with Mt. Fuji at the far end", ja: "正面に富士山を望む玄関ホール" },
  "stairs-up": { ...P, category: "exterior", en: "The timber staircase to the second floor", ja: "2階へ続く木の階段" },
  "stairs-down": { ...P, category: "exterior", en: "Looking down the staircase from the second floor", ja: "2階から見下ろす階段" },
} as const satisfies Record<string, PhotoRecord>;

export type PhotoKey = keyof typeof PHOTOS;

export const photoUrl = (key: PhotoKey): string => `/photos/lumina-fuji/${key}.jpg`;

/** 表示用に URL・寸法・その言語の代替テキストをまとめて返す */
export function photo(key: PhotoKey, locale: string) {
  const p = PHOTOS[key];
  return { src: photoUrl(key), width: p.w as number, height: p.h as number, alt: locale === "ja" ? p.ja : p.en };
}

/** ギャラリーの並び順（初期データ用） */
export const GALLERY_ORDER: PhotoKey[] = [
  "diamond-fuji",
  "living-fuji",
  "dining-table-fuji",
  "exterior-dusk",
  "table-setting-portrait",
  "living-wide",
  "oled-triangle",
  "bedroom-2",
  "sunset-fuji",
  "entrance-fuji",
  "champagne-fuji",
  "kitchen",
  "bedroom-1-fuji",
  "bath-tub",
  "balcony-fuji",
  "dining-room",
  "oled-diamond",
  "living-fuji-2",
  "powder-room",
  "exterior-lawn",
  "bedroom-1-wide",
  "matcha",
  "living-glass-wall",
  "hall-window-fuji",
  "oled-ceiling",
  "dining-long-table",
  "vanity-mirror",
  "bedroom-2-wide",
  "stairs-up",
  "cap-cloud-fuji",
  "kitchen-louvre",
  "living-room",
  "sign",
  "bedroom-1",
  "dining-kitchen",
  "shower-2f",
  "balcony-glass",
  "table-setting",
  "hall-lamps",
  "glass-fuji",
  "bedroom-2-fuji",
  "living-sofa-fuji",
  "towels",
  "exterior-fuji",
  "kitchen-counter",
  "oled-bracket",
  "tableware",
  "approach",
  "bath-vanity",
  "bedroom-3",
  "dusk-fuji",
  "stairs-down",
  "gas-hob",
  "balcony-wide",
  "bathtub-detail",
  "oled-wall-light",
  "bedroom-1-tv",
  "coffee",
  "bath-2f",
  "exterior-day",
  "laundry",
  "hair-dryer",
  "bedroom-3-day",
  "smart-lock",
];

const BY_URL = new Map<string, PhotoKey>((Object.keys(PHOTOS) as PhotoKey[]).map((k) => [photoUrl(k), k]));

/** URL から寸法を引く（管理画面で追加した写真など、台帳にないものは null） */
export function photoSize(url: string): { width: number; height: number } | null {
  const key = BY_URL.get(url);
  return key ? { width: PHOTOS[key].w, height: PHOTOS[key].h } : null;
}
