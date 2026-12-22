import {
  customerRetailPrice,
  isExpired,
  normalizeExpiryDate,
  promotionStatus,
  stockStatus,
  type ProductRow,
} from './catalog'

export interface CustomerProductCard {
  sku: string
  name: string
  description: string
  category: string
  variant: string
  retailPrice: number
  currency: 'Ks' | '¥'
  stock: 'in_stock'
  imageUrl: string
  expiryDate: string
}

export type CustomerProductResult =
  | { status: 'ready'; product: CustomerProductCard }
  | { status: 'out_of_stock'; sku: string; name: string }
  | { status: 'staff_check'; reason: string }
  | { status: 'expired' }

/**
 * Whitelists customer-visible fields. Wholesale price is never copied into
 * the returned object. Unverified promotions or malformed source data fail closed.
 * The caller supplies the current Asia/Yangon date as YYYY-MM-DD.
 */
export function toCustomerProductCard(
  row: ProductRow,
  yangonDate: string,
): CustomerProductResult {
  if (!row.sku.trim() || !row.name.trim()) {
    return { status: 'staff_check', reason: 'product_identity_unverified' }
  }

  // A blank expiry cell is allowed; only a present but invalid date needs staff verification.
  const normalizedExpiry = row.expiryDate.trim() ? normalizeExpiryDate(row.expiryDate) : null
  const expired = row.expiryDate.trim() ? isExpired(row.expiryDate, yangonDate) : false
  if (row.expiryDate.trim() && !normalizedExpiry) return { status: 'staff_check', reason: 'expiry_date_unverified' }
  if (expired === null) return { status: 'staff_check', reason: 'expiry_date_unverified' }
  if (expired) return { status: 'expired' }

  const stock = stockStatus(row.stock)
  if (stock === 'staff_check') return { status: 'staff_check', reason: 'invalid_stock_value' }
  if (stock === 'out_of_stock') {
    return { status: 'out_of_stock', sku: row.sku, name: row.name }
  }

  if (promotionStatus(row.promotion) !== 'non_sale') {
    return { status: 'staff_check', reason: 'promotion_requires_staff_confirmation' }
  }

  const price = customerRetailPrice(row)
  if (!price || price.price <= 0) {
    return { status: 'staff_check', reason: 'retail_price_or_currency_unverified' }
  }
  const imageUrl = /^https?:\/\//i.test(row.imageUrl.trim()) ? row.imageUrl.trim() : ''

  return {
    status: 'ready',
    product: {
      sku: row.sku,
      name: row.name,
      description: row.description,
      category: row.category,
      variant: row.variant,
      retailPrice: price.price,
      currency: price.currency,
      stock: 'in_stock',
      imageUrl,
      expiryDate: normalizedExpiry?.display ?? '',
    },
  }
}
