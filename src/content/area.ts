/** 立地・アクセス・季節の案内（公的な観光情報で確認できた範囲の内容） */
import type { L10n } from "./site";

/** note はトップの一覧に添える短い説明 */
export const PLACES: { name: L10n; note: L10n; text: L10n }[] = [
  {
    name: { en: "Hirano Beach", ja: "平野の浜" },
    note: { en: "Mt. Fuji across the water", ja: "湖越しの富士山" },
    text: { en: "The lakeshore of the Hirano area, with Mt. Fuji across the water.", ja: "平野エリアの湖畔。湖の向こうに富士山を望みます。" },
  },
  {
    name: { en: "Ishiwari Shrine", ja: "石割神社" },
    note: { en: "About 400 stone steps", ja: "約400段の石段" },
    text: {
      en: "A mountain shrine reached by about 400 stone steps. Its sacred object is a giant boulder with a crack you can walk through.",
      ja: "約400段の石段を登った先にある、山の中の神社。人が通り抜けられる割れ目の入った巨岩が御神体です。",
    },
  },
  {
    name: { en: "Panorama-dai", ja: "パノラマ台" },
    note: { en: "Viewpoint at 1,090 m", ja: "標高1,090mの展望台" },
    text: { en: "A roadside viewpoint at 1,090 m, above the lake and facing Mt. Fuji.", ja: "標高1,090mの道沿いの展望台。湖と富士山を一度に見渡せます。" },
  },
  {
    name: { en: "Hana no Miyako Park", ja: "山中湖 花の都公園" },
    note: { en: "Flowers for each season", ja: "季節の花畑" },
    text: { en: "A flower park on the highland, planted for each season with Mt. Fuji behind.", ja: "富士山を背景に、季節の花が広がる高原の公園。" },
  },
  {
    name: { en: "Oshino Hakkai", ja: "忍野八海" },
    note: { en: "Eight spring-fed ponds", ja: "8つの湧水池" },
    text: { en: "Eight spring-fed ponds, part of the Mt. Fuji World Heritage site.", ja: "8つの湧水池。富士山の世界文化遺産の構成資産です。" },
  },
  {
    name: { en: "Fuji-Q Highland", ja: "富士急ハイランド" },
    note: { en: "Roller coasters", ja: "絶叫マシン" },
    text: { en: "An amusement park known for its roller coasters.", ja: "絶叫マシンで知られる遊園地。" },
  },
];

export const SEASONS: { name: L10n; months: L10n; text: L10n }[] = [
  {
    name: { en: "Winter", ja: "冬" },
    months: { en: "December to February", ja: "12月〜2月" },
    text: {
      en: "The months when Mt. Fuji is most often clear, above all early in the morning. Around Lake Yamanaka the sun can be seen setting on the summit, the Diamond Fuji, from about mid-October to late February.",
      ja: "一年でもっとも富士山が見えやすい季節。とくに朝は空気が澄みます。山中湖周辺では10月中旬から2月下旬ごろまで、山頂に夕日が重なるダイヤモンド富士が見られます。",
    },
  },
  {
    name: { en: "Spring", ja: "春" },
    months: { en: "March to May", ja: "3月〜5月" },
    text: {
      en: "Snow stays on the upper slopes while the lakeside turns green. Hana no Miyako Park holds a tulip festival.",
      ja: "山頂に雪を残したまま、湖畔が緑に変わる季節。花の都公園ではチューリップの催しがあります。",
    },
  },
  {
    name: { en: "Summer", ja: "夏" },
    months: { en: "June to August", ja: "6月〜8月" },
    text: {
      en: "Cooler than Tokyo, at about 1,000 m above sea level. Fireworks go up over the lake on 1 August. Cloud often covers Mt. Fuji by day, so look out early.",
      ja: "標高およそ1,000m、東京より涼しい高原の夏。8月1日には湖畔で花火が上がります。日中は雲がかかりやすいので、富士山は早朝がおすすめです。",
    },
  },
  {
    name: { en: "Autumn", ja: "秋" },
    months: { en: "September to November", ja: "9月〜11月" },
    text: {
      en: "Maples along the lake turn from late October to mid-November, when the shore is lit for the autumn leaves festival.",
      ja: "湖畔の紅葉は10月下旬から11月中旬。紅葉まつりの時期には、夜のライトアップも楽しめます。",
    },
  },
];
