import type { Currency } from "./catalog";

export interface DeliveryRoute {
  origin: string; destination: string; ratePerKg: number; currency: string; active: string;
}
export type DeliveryQuote =
  | { status: "quoted"; billableWeightKg: number; ratePerKg: number; currency: Currency; fee: number; demo: boolean }
  | { status: "staff_check"; reason: string }
  | { status: "redirect"; destination: "S_AND_M_STORE" };

export function quoteDelivery(input: {
  origin: string; destination: string; totalWeightKg: number; routeRows: DeliveryRoute[];
  demoRateConfirmed: boolean;
}): DeliveryQuote {
  const { origin, destination, totalWeightKg, routeRows, demoRateConfirmed } = input;
  if (/myanmar/i.test(origin) && /japan/i.test(destination)) return { status: "redirect", destination: "S_AND_M_STORE" };
  if (!Number.isFinite(totalWeightKg) || totalWeightKg <= 0) return { status: "staff_check", reason: "invalid_weight" };
  const matches = routeRows.filter(r => r.origin === origin && r.destination === destination && r.active === "Yes");
  if (matches.length !== 1) return { status: "staff_check", reason: matches.length === 0 ? "route_missing" : "duplicate_active_routes" };
  const row = matches[0];
  if (!Number.isFinite(row.ratePerKg) || row.ratePerKg < 0 || (row.currency !== "Ks" && row.currency !== "¥")) return { status: "staff_check", reason: "invalid_rate_or_currency" };
  const demo = /japan/i.test(origin) && /yangon/i.test(destination) && !demoRateConfirmed;
  return { status: "quoted", billableWeightKg: Math.ceil(totalWeightKg), ratePerKg: row.ratePerKg, currency: row.currency, fee: Math.ceil(totalWeightKg) * row.ratePerKg, demo };
}
