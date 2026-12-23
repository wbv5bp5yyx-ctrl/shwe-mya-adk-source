import type { Currency } from './catalog'

export interface DeliveryRoute {
  routeCode?: string
  origin: string
  destination: string
  ratePerKg: number
  currency: string
  active: string
}

export type DeliveryQuote =
  | { status: 'quoted'; routeCode: string; billableWeightKg: number; ratePerKg: number; currency: Currency; fee: number; demo: false }
  | { status: 'staff_check'; reason: string }
  | { status: 'redirect'; destination: 'S_AND_M_STORE' }

export function quoteDelivery(input: {
  origin: string
  destination: string
  totalWeightKg: number
  routeRows: DeliveryRoute[]
  demoRateConfirmed?: boolean
}): DeliveryQuote {
  const { origin, destination, totalWeightKg, routeRows } = input
  if (/myanmar/i.test(origin) && /japan/i.test(destination)) {
    return { status: 'redirect', destination: 'S_AND_M_STORE' }
  }
  if (!Number.isFinite(totalWeightKg) || totalWeightKg <= 0) {
    return { status: 'staff_check', reason: 'invalid_weight' }
  }

  const matches = routeRows.filter(
    route => route.origin === origin && route.destination === destination && route.active === 'Yes',
  )
  if (matches.length !== 1) {
    return { status: 'staff_check', reason: matches.length === 0 ? 'route_missing' : 'duplicate_active_routes' }
  }

  const route = matches[0]
  if (!route.routeCode?.trim() || !Number.isFinite(route.ratePerKg) || route.ratePerKg <= 0 ||
      (route.currency !== 'Ks' && route.currency !== '¥')) {
    return { status: 'staff_check', reason: 'invalid_rate_or_currency' }
  }

  const billableWeightKg = Math.ceil(totalWeightKg)
  return {
    status: 'quoted',
    routeCode: route.routeCode,
    billableWeightKg,
    ratePerKg: route.ratePerKg,
    currency: route.currency,
    fee: billableWeightKg * route.ratePerKg,
    demo: false,
  }
}


export type DeliveryRateLookup =
  | { status: 'matched'; routeCode: string; origin: string; destination: string; ratePerKg: number; currency: Currency }
  | { status: 'staff_check'; reason: string }
  | { status: 'redirect'; destination: 'S_AND_M_STORE' }
  | { status: 'staff_packing_required' }

const JAPAN_DOMESTIC_LOCATIONS = new Set([
  'hokkaido', 'aomori', 'iwate', 'miyagi', 'akita', 'yamagata', 'fukushima',
  'ibaraki', 'tochigi', 'gunma', 'saitama', 'chiba', 'tokyo', 'kanagawa',
  'niigata', 'toyama', 'ishikawa', 'fukui', 'yamanashi', 'nagano', 'gifu',
  'shizuoka', 'aichi', 'mie', 'shiga', 'kyoto', 'osaka', 'hyogo', 'nara',
  'wakayama', 'tottori', 'shimane', 'okayama', 'hiroshima', 'yamaguchi',
  'tokushima', 'kagawa', 'ehime', 'kochi', 'fukuoka', 'saga', 'nagasaki',
  'kumamoto', 'oita', 'miyazaki', 'kagoshima', 'okinawa',
  '北海道', '青森県', '岩手県', '宮城県', '秋田県', '山形県', '福島県',
  '茨城県', '栃木県', '群馬県', '埼玉県', '千葉県', '東京都', '神奈川県',
  '新潟県', '富山県', '石川県', '福井県', '山梨県', '長野県', '岐阜県',
  '静岡県', '愛知県', '三重県', '滋賀県', '京都府', '大阪府', '兵庫県',
  '奈良県', '和歌山県', '鳥取県', '島根県', '岡山県', '広島県', '山口県',
  '徳島県', '香川県', '愛媛県', '高知県', '福岡県', '佐賀県', '長崎県',
  '熊本県', '大分県', '宮崎県', '鹿児島県', '沖縄県',
  'yokohama', 'kawasaki', 'sagamihara', 'nagoya', 'shizuoka city',
  'hamamatsu', 'kyoto city', 'osaka city', 'sakai', 'kobe', 'himeji',
  'okayama city', 'hiroshima city', 'kitakyushu', 'fukuoka city', 'sapporo',
  'sendai', 'chiba city', 'saitama city'
]);

function isJapanDomesticLocation(value: string): boolean {
  const normalized = value.trim().toLocaleLowerCase();
  return JAPAN_DOMESTIC_LOCATIONS.has(normalized);
}

/** Route-only inquiry. Reads one A:F table snapshot and never calculates a fee without verified weight. */
export function lookupDeliveryRate(input: {
  origin: string
  destination: string
  routeRows: DeliveryRoute[]
}): DeliveryRateLookup {
  const origin = input.origin.trim()
  const destination = input.destination.trim()
  if (!origin || !destination) return { status: 'staff_check', reason: 'route_missing' }
  if (/myanmar|မြန်မာ/i.test(origin) && /japan|ဂျပန်|日本/i.test(destination)) {
    return { status: 'redirect', destination: 'S_AND_M_STORE' }
  }
  const originIsJapan = /japan|ဂျပန်|日本/i.test(origin) || isJapanDomesticLocation(origin);
  if (originIsJapan && isJapanDomesticLocation(destination)) {
    return { status: 'staff_packing_required' }
  }
  const matches = input.routeRows.filter(route =>
    route.origin.trim() === origin && route.destination.trim() === destination && route.active.trim() === 'Yes',
  )
  if (matches.length !== 1) {
    return { status: 'staff_check', reason: matches.length === 0 ? 'route_missing' : 'duplicate_active_routes' }
  }
  const route = matches[0]
  if (!route.routeCode?.trim() || !Number.isFinite(route.ratePerKg) || route.ratePerKg <= 0 ||
      (route.currency !== 'Ks' && route.currency !== '¥')) {
    return { status: 'staff_check', reason: 'invalid_rate_or_currency' }
  }
  return {
    status: 'matched',
    routeCode: route.routeCode,
    origin: route.origin,
    destination: route.destination,
    ratePerKg: route.ratePerKg,
    currency: route.currency,
  }
}
