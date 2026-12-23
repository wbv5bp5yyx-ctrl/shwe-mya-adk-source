export type Currency = "Ks" | "¥";
export type StockStatus = "in_stock" | "out_of_stock" | "staff_check";
export type PromotionStatus = "sale" | "non_sale" | "staff_check";

export interface ProductRow {
  sku: string; name: string; description: string; category: string; variant: string;
  retailPrice: number | null; wholesalePrice: number | null; promotion: string;
  stock: unknown; imageUrl: string; weightKg: number | null; currency: string; expiryDate: string; rowNumber?: number;
}

export function parseCurrency(value: string): Currency | null {
  return value === "Ks" || value === "¥" ? value : null;
}
export function stockStatus(value: unknown): StockStatus {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) return "in_stock";
  if (typeof value === "string" && /^\d+$/.test(value.trim()) && Number.isSafeInteger(Number(value)) && Number(value) > 0) return "in_stock";
  if (value === 0 || value === "0" || value === "-") return "out_of_stock";
  return "staff_check";
}
export function promotionStatus(value: string): PromotionStatus {
  if (value === "No") return "non_sale";
  if (value === "Yes") return "sale";
  return "staff_check";
}
export function customerRetailPrice(product: ProductRow): { price: number; currency: Currency } | null {
  if (promotionStatus(product.promotion) !== "non_sale" || product.retailPrice === null) return null;
  const currency = parseCurrency(product.currency);
  if (!currency || !Number.isFinite(product.retailPrice) || product.retailPrice < 0) return null;
  return { price: product.retailPrice, currency };
}
// Wholesale price is intentionally excluded from every customer-facing formatter.
export function normalizeExpiryDate(value: string): { iso: string; display: string } | null {
  const text = value.trim()
  let year: number
  let month: number
  let day: number
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  if (iso) {
    year = Number(iso[1]); month = Number(iso[2]); day = Number(iso[3])
  } else {
    const dayFirst = /^(\d{1,2})([./-])(\d{1,2})\2(\d{4})$/.exec(text)
    if (!dayFirst) return null
    day = Number(dayFirst[1]); month = Number(dayFirst[3]); year = Number(dayFirst[4])
  }
  if (year < 1 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) return null
  const parsed = new Date(0)
  parsed.setUTCFullYear(year, month - 1, day)
  parsed.setUTCHours(0, 0, 0, 0)
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) return null
  const isoDate = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  const display = `${String(day).padStart(2, '0')}.${String(month).padStart(2, '0')}.${String(year).padStart(4, '0')}`
  return { iso: isoDate, display }
}

export function isExpired(expiryDate: string, yangonDate: string): boolean | null {
  const normalizedExpiry = normalizeExpiryDate(expiryDate)
  const normalizedToday = normalizeExpiryDate(yangonDate)
  if (!normalizedExpiry || !normalizedToday || normalizedToday.iso !== yangonDate) return null
  return normalizedExpiry.iso < normalizedToday.iso
}

export function currentYangonDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Yangon",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
