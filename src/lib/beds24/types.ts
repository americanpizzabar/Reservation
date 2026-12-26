/**
 * Beds24 連携で使う型（サーバー・管理画面・テスト共用。値の処理は mapping.ts、通信は client.ts）
 * API の定義: https://beds24.com/api/v2/
 */

/** 管理画面「Beds24連携」で決める設定（properties.beds24_settings） */
export type Beds24Settings = {
  /** Beds24 の物件（部屋は properties.external_property_id に roomId を保存） */
  propertyId: number;
  propertyName: string;
  roomName: string;
  /** 使う日別料金の番号（1〜16）。0 = 料金はサイトの設定を使い、Beds24 からは空室だけを取り込む */
  priceColumn: number;
  /** Beds24 の最低泊数をサイトにも適用するか（既定は適用しない＝1泊から予約できる） */
  applyMinStay: boolean;
  /** 清掃費も Beds24 の値を使うか */
  useCleaningFee: boolean;
};

export type Beds24PriceRule = {
  id: number;
  name: string;
  minStay: number | null;
  /** 追加人数料金（0 = なし）。サイトの料金には反映しないため、設定があるときは管理画面で知らせる */
  extraPerson: number;
  extraChild: number;
};

export type Beds24Room = {
  propertyId: number;
  propertyName: string;
  currency: string | null;
  roomId: number;
  roomName: string;
  /** 同じ部屋タイプの数（一棟貸しは 1） */
  qty: number;
  maxPeople: number | null;
  /** 最低・最長泊数の数え方：チェックイン日だけを見る / 滞在する全日を見る */
  restrictionStrategy: "firstNight" | "stayThrough";
  cleaningFee: number | null;
  priceRules: Beds24PriceRule[];
};

/** 最後の同期で取り込んだ内容の要約（properties.beds24_status） */
export type Beds24Status = {
  /** 最後に取り込みに成功した時刻（ISO 8601） */
  syncedAt: string | null;
  room: Beds24Room | null;
  /** 部屋の情報（泊数の数え方・清掃費など）を最後に読み直した時刻 */
  roomCheckedAt: string | null;
  days: number;
  /** 料金が入っている日・予約できない日・休止にしている日 */
  priced: number;
  closed: number;
  blackout: number;
  /** Beds24 で最低2泊以上になっている日 */
  minStayDays: number;
  noCheckIn: number;
  noCheckOut: number;
};

export type Beds24Account = {
  ownerId: number | null;
  deviceName: string | null;
  /** 許可されている操作（例: read:bookings, write:inventory） */
  scopes: string[];
  linkedProperties: boolean;
};

/* ------------------------------ API の応答 ------------------------------ */
export type Beds24Override = "none" | "blackout" | "exception" | "noCheckIn" | "noCheckOut" | "noCheckInOrCheckOut";

/** GET /inventory/rooms/calendar の1区間（from〜to は両端を含む） */
export type Beds24CalendarRange = {
  from?: string;
  to?: string;
  numAvail?: number | null;
  minStay?: number | null;
  maxStay?: number | null;
  multiplier?: number | string | null;
  override?: Beds24Override | null;
} & { [key: `price${number}` | `linkedPrice${number}`]: number | string | null | undefined };

/** GET /inventory/rooms/availability：日付 → 予約できるか */
export type Beds24Availability = Record<string, boolean>;

export type Beds24BookingStatus = "confirmed" | "request" | "new" | "cancelled" | "black" | "inquiry";

/** GET /bookings の1件（照合に使う項目だけ） */
export type Beds24Booking = {
  id: number;
  roomId: number;
  status: Beds24BookingStatus;
  arrival: string;
  departure: string;
  notes?: string | null;
  refererEditable?: string | null;
  infoItems?: { code?: string | null; text?: string | null }[] | null;
};

export type Beds24Message = { action?: string; field?: string; message?: string };

/** POST /bookings の1件分の結果（success が false でも予約が作られている場合は new.id が入る） */
export type Beds24WriteResult = {
  success?: boolean;
  new?: { id?: number | string } | null;
  modified?: { id?: number | string } | null;
  errors?: Beds24Message[] | null;
  warnings?: Beds24Message[] | null;
};
