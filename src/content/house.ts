/**
 * 間取り図と部屋の案内。
 * 図形は掲載されている間取り図をなぞって簡略化したもの（縮尺は正確ではない）。座標は 1440 幅の図面基準。
 */
import type { PhotoKey } from "./photos";
import type { L10n } from "./site";

export type Room = {
  id: string;
  floor: 1 | 2;
  name: L10n;
  text: L10n;
  facts: L10n[];
  photos: PhotoKey[];
  /** 間取り図上の輪郭 */
  points: string;
  /** 部屋名を置く位置 */
  label: [number, number];
  /** 図が小さいときの短い部屋名（null は、入りきらないので出さない） */
  short?: L10n | null;
};

export const ROOMS: Room[] = [
  {
    id: "living",
    floor: 2,
    name: { en: "Living room", ja: "リビング" },
    short: { en: "Living", ja: "リビング" },
    text: {
      en: "An L-shaped sofa turned towards Mt. Fuji, with glass from floor to ceiling and the balcony just outside.",
      ja: "富士山に向けて置いたL字のソファ。床から天井までのガラスの外は、そのままバルコニーです。",
    },
    facts: [
      { en: "Large TV with soundbar", ja: "大画面テレビ・サウンドバー" },
      { en: "Fibre Wi-Fi", ja: "光回線Wi-Fi" },
      { en: "OLED lighting", ja: "有機EL照明" },
    ],
    photos: ["living-fuji-2", "living-sofa-fuji", "living-room"],
    points: "850,312 1363,312 1363,798 850,798",
    label: [1112, 655],
  },
  {
    id: "dining",
    floor: 2,
    name: { en: "Dining", ja: "ダイニング" },
    text: {
      en: "A long table for eight beside the windows, so everyone sits with the view.",
      ja: "窓辺に延びる8人掛けの長いテーブル。食事のあいだも、富士山がそばにあります。",
    },
    facts: [
      { en: "Seats 8", ja: "8席" },
      { en: "Plates, cutlery and wine glasses", ja: "食器・カトラリー・ワイングラス" },
    ],
    photos: ["dining-long-table", "dining-table-fuji", "table-setting"],
    points: "372,312 850,312 850,585 372,585",
    label: [612, 548],
  },
  {
    id: "kitchen",
    floor: 2,
    name: { en: "Kitchen", ja: "キッチン" },
    text: {
      en: "An island kitchen under a timber louvre ceiling, next to the dining table.",
      ja: "木ルーバーの天井の下に、食卓と隣り合うアイランドキッチン。",
    },
    facts: [
      { en: "Four-burner gas hob, oven and microwave", ja: "4口ガスコンロ・オーブン・電子レンジ" },
      { en: "Fridge with freezer, dishwasher", ja: "冷凍冷蔵庫・食洗機" },
      { en: "Rice cooker, toaster, kettle, coffee maker", ja: "炊飯器・トースター・ケトル・コーヒーメーカー" },
      { en: "Pots and pans, oil, salt and pepper", ja: "鍋・フライパン・油・塩・こしょう" },
    ],
    photos: ["kitchen", "kitchen-counter", "dining-kitchen"],
    points: "372,585 850,585 850,875 372,875",
    label: [588, 765],
  },
  {
    id: "balcony",
    floor: 2,
    name: { en: "Balcony", ja: "バルコニー" },
    text: {
      en: "A wide balcony off the living room with a glass balustrade, facing Mt. Fuji.",
      ja: "リビングから出られる広いバルコニー。ガラスの手すりの向こうに富士山を望みます。",
    },
    facts: [],
    photos: ["balcony-glass", "balcony-fuji", "balcony-wide"],
    points: "735,165 945,183 1285,70 1350,290 735,297",
    label: [1062, 225],
  },
  {
    id: "bedroom-3",
    floor: 2,
    name: { en: "Bedroom 3", ja: "寝室3" },
    text: {
      en: "A room beside the dining area for larger groups. Two floor mattresses are laid out here.",
      ja: "ダイニングの隣の一室。人数が多いときは、床置きマットレスを2枚敷いてお使いいただけます。",
    },
    facts: [{ en: "2 floor mattresses", ja: "床置きマットレス 2枚" }],
    photos: ["bedroom-3", "bedroom-3-day"],
    points: "83,312 365,312 365,608 83,608",
    label: [224, 470],
  },
  {
    id: "shower",
    floor: 2,
    name: { en: "Shower room", ja: "シャワールーム" },
    text: {
      en: "A shower, basin and toilet on the living floor.",
      ja: "リビングと同じ2階に、シャワー・洗面・トイレをまとめています。",
    },
    facts: [
      { en: "Overhead shower", ja: "オーバーヘッドシャワー" },
      { en: "Bidet toilet", ja: "温水洗浄便座" },
    ],
    photos: ["shower-2f", "bath-2f"],
    points: "83,625 250,625 250,835 213,835 213,925 83,925",
    label: [166, 742],
    short: null,
  },
  {
    id: "bedroom-1",
    floor: 1,
    name: { en: "Bedroom 1", ja: "寝室1" },
    text: {
      en: "Three beds against a terracotta wall, with Mt. Fuji in the window.",
      ja: "テラコッタ色の壁に、ベッドが3台。窓の外に富士山を望みます。",
    },
    facts: [
      { en: "2 single beds, 1 semi-double bed", ja: "シングル 2台・セミダブル 1台" },
      { en: "Dual-layer pocket-coil mattresses", ja: "2層ポケットコイルマットレス" },
      { en: "TV and wardrobe", ja: "テレビ・クローゼット" },
    ],
    photos: ["bedroom-1", "bedroom-1-fuji", "bedroom-1-wide"],
    points: "980,182 1200,133 1262,128 1278,215 1328,535 1090,578 1030,520",
    label: [1150, 368],
  },
  {
    id: "bedroom-2",
    floor: 1,
    name: { en: "Bedroom 2", ja: "寝室2" },
    text: {
      en: "Two single beds against a deep blue wall, with Mt. Fuji in the window.",
      ja: "深い青の壁に、シングルベッドが2台。ここからも富士山が見えます。",
    },
    facts: [
      { en: "2 single beds", ja: "シングル 2台" },
      { en: "Dual-layer pocket-coil mattresses", ja: "2層ポケットコイルマットレス" },
    ],
    photos: ["bedroom-2", "bedroom-2-wide", "bedroom-2-fuji"],
    points: "712,228 950,185 1003,490 765,530",
    label: [858, 368],
  },
  {
    id: "bath",
    floor: 1,
    name: { en: "Bathroom", ja: "浴室" },
    short: { en: "Bath", ja: "浴室" },
    text: {
      en: "A black bathtub with a headrest, beside a powder room with two basins.",
      ja: "ヘッドレスト付きの黒い浴槽。隣の洗面室には、洗面ボウルが2つ並びます。",
    },
    facts: [
      { en: "Shampoo, conditioner and body soap", ja: "シャンプー・コンディショナー・ボディソープ" },
      { en: "Towels and hair dryer", ja: "タオル・ヘアドライヤー" },
    ],
    photos: ["bath-tub", "vanity-mirror", "powder-room"],
    points: "380,390 538,350 566,345 700,318 738,505 600,540 582,553 410,530",
    label: [556, 446],
  },
  {
    id: "hall",
    floor: 1,
    name: { en: "Entrance and hall", ja: "玄関・ホール" },
    text: {
      en: "Open the front door and Mt. Fuji is already there, framed by the window at the far end.",
      ja: "扉を開けると、正面の窓に富士山。到着した瞬間から、景色が始まります。",
    },
    facts: [{ en: "Smart lock with keypad", ja: "テンキー式スマートロック" }],
    photos: ["entrance-fuji", "hall-lamps", "sign"],
    points: "68,392 362,392 395,552 395,650 332,650 332,805 190,805 190,662 180,480 68,462",
    label: [274, 560],
    short: { en: "Hall", ja: "玄関" },
  },
  {
    id: "terrace",
    floor: 1,
    name: { en: "Terrace", ja: "テラス" },
    text: {
      en: "An open terrace off the hall and powder room, on the Mt. Fuji side of the house.",
      ja: "ホールと洗面室から出られる、富士山側のテラスです。",
    },
    facts: [],
    photos: ["exterior-lawn"],
    points: "76,259 352,232 690,194 705,285 545,322 375,358 374,372 76,372",
    label: [290, 305],
  },
  {
    id: "laundry",
    floor: 1,
    name: { en: "Laundry", ja: "ランドリー" },
    text: {
      en: "A washer and a dryer for longer stays.",
      ja: "洗濯機と乾燥機を備えています。連泊でもお使いいただけます。",
    },
    facts: [{ en: "Iron and drying rack", ja: "アイロン・室内物干し" }],
    photos: ["laundry"],
    points: "400,662 515,662 515,805 400,805",
    label: [457, 742],
    short: null,
  },
];

/** 図面に描くが選択はできない場所 */
export const PLAN_STATIC: { floor: 1 | 2; points: string; kind: "path" | "private"; name?: L10n; label?: [number, number] }[] = [
  { floor: 1, points: "395,552 565,575 745,527 768,552 1008,502 1022,584 880,612 722,655 722,740 638,740 638,650 395,650", kind: "path", name: { en: "Corridor", ja: "廊下" }, label: [668, 612] },
  { floor: 1, points: "535,662 628,662 628,805 535,805", kind: "path", name: { en: "Toilet", ja: "トイレ" }, label: [582, 742] },
  { floor: 1, points: "638,740 722,740 722,940 588,915 588,820 638,820", kind: "path", name: { en: "Stairs", ja: "階段" }, label: [664, 852] },
  { floor: 1, points: "48,825 335,825 335,975 48,975", kind: "path", name: { en: "Approach", ja: "アプローチ" }, label: [190, 908] },
  { floor: 1, points: "342,668 383,668 383,805 342,805", kind: "private" },
  { floor: 1, points: "355,825 578,825 578,910 355,883", kind: "private" },
  { floor: 1, points: "1200,128 1325,50 1335,125 1375,528 1328,535 1278,215 1262,128", kind: "private" },
  { floor: 2, points: "95,165 728,165 728,297 245,297", kind: "private" },
  { floor: 2, points: "268,625 348,625 348,828 268,828", kind: "private" },
  { floor: 2, points: "850,812 1363,812 1363,930 1000,880 850,875", kind: "path", name: { en: "Stairs", ja: "階段" }, label: [1090, 852] },
];

/** 建物の外形線 */
export const PLAN_OUTLINE: Record<1 | 2, string> = {
  1: "50,248 692,180 712,215 1165,132 1328,14 1412,548 1005,610 740,670 742,967 340,905 340,975 48,975 48,802 160,802 160,480 50,480",
  2: "58,144 945,144 1290,34 1386,292 1388,960 975,898 350,898 350,846 238,846 238,952 58,952",
};
