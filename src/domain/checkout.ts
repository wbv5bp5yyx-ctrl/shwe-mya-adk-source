import type { Currency } from "./catalog";

export interface BasketLine { quantity: number; unitPrice: number; currency: Currency; sale: boolean; unitWeightKg: number; }
export interface BasketTotal { currency: Currency; goodsSubtotal: number; totalWeightKg: number; deliveryFee: number; total: number; billableWeightKg: number; }

export function calculateBasket(lines: BasketLine[], deliveryRatePerKg: number, deliveryCurrency: Currency): BasketTotal {
  if (!lines.length) throw new Error("Basket is empty");
  if (!Number.isFinite(deliveryRatePerKg) || deliveryRatePerKg <= 0) throw new Error("Invalid delivery rate");
  const currencies = new Set(lines.map(x => x.currency));
  if (currencies.size !== 1 || !currencies.has(deliveryCurrency)) throw new Error("Mixed or mismatched currency; staff confirmation required");
  for (const line of lines) {
    if (!Number.isSafeInteger(line.quantity) || line.quantity <= 0) throw new Error("Invalid quantity");
    if (!Number.isFinite(line.unitPrice) || line.unitPrice <= 0 || !Number.isFinite(line.unitWeightKg) || line.unitWeightKg <= 0) throw new Error("Invalid product data");
  }
  const currency = lines[0].currency;
  const goodsSubtotal = lines.reduce((sum, x) => sum + x.quantity * x.unitPrice, 0);
  const totalWeightKg = lines.reduce((sum, x) => sum + x.quantity * x.unitWeightKg, 0);
  const billableWeightKg = Math.ceil(totalWeightKg);
  const allNonSale = lines.every(x => !x.sale);
  const freeYenDelivery = currency === "¥" && allNonSale && goodsSubtotal >= 8000;
  const deliveryFee = freeYenDelivery ? 0 : billableWeightKg * deliveryRatePerKg;
  return { currency, goodsSubtotal, totalWeightKg, billableWeightKg, deliveryFee, total: goodsSubtotal + deliveryFee };
}

export type PaymentDecision = "pending_staff_verification" | "paid";
export function paymentStatusFromProof(_proofReceived: boolean): PaymentDecision {
  // A screenshot is evidence only. Only an authorized staff verification can mark Paid.
  return "pending_staff_verification";
}
