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
export function isExpired(expiryDate: string, yangonDate: string): boolean | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expiryDate) || !/^\d{4}-\d{2}-\d{2}$/.test(yangonDate)) return null;
  const [y,m,d] = expiryDate.split("-").map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  if (parsed.getUTCFullYear() !== y || parsed.getUTCMonth() !== m - 1 || parsed.getUTCDate() !== d) return null;
  return expiryDate < yangonDate;
}
