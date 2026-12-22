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


export interface CustomerProductInquiryCard {
  sku: string
  name: string
  description: string
  category: string
  variant: string
  stockStatus: 'in_stock' | 'out_of_stock' | 'staff_check'
  stockQuantity?: number
  expiryStatus: 'verified' | 'missing' | 'staff_check'
  expiryDate?: string
  priceStatus: 'verified' | 'staff_check'
  priceReason?: string
  retailPrice?: number
  currency?: 'Ks' | '¥'
  imageAvailable: boolean
}

export type CustomerProductInquiryResult =
  | { status: 'matched'; product: CustomerProductInquiryCard }
  | { status: 'expired' }
  | { status: 'staff_check'; reason: string }

/**
 * Inquiry-only projection: preserve safe product details and image eligibility
 * even when promotion/price/expiry needs staff confirmation. Checkout continues
 * to use the stricter toCustomerProductCard validator above.
 */
export function toCustomerProductInquiryCard(
  row: ProductRow,
  yangonDate: string,
): CustomerProductInquiryResult {
  if (!row.sku.trim() || !row.name.trim()) {
    return { status: 'staff_check', reason: 'product_identity_unverified' }
  }

  const normalizedExpiry = row.expiryDate.trim() ? normalizeExpiryDate(row.expiryDate) : null
  let expiryStatus: CustomerProductInquiryCard['expiryStatus'] = 'missing'
  if (row.expiryDate.trim()) {
    if (!normalizedExpiry) {
      expiryStatus = 'staff_check'
    } else {
      const expired = isExpired(row.expiryDate, yangonDate)
      if (expired === null) expiryStatus = 'staff_check'
      else if (expired) return { status: 'expired' }
      else expiryStatus = 'verified'
    }
  }

  const stock = stockStatus(row.stock)
  const stockQuantity = typeof row.stock === 'number'
    ? row.stock
    : typeof row.stock === 'string' && /^\\d+$/.test(row.stock.trim())
      ? Number(row.stock.trim())
      : undefined

  const promotion = promotionStatus(row.promotion)
  const price = promotion === 'non_sale' ? customerRetailPrice(row) : null
  const priceStatus = price ? 'verified' : 'staff_check'
  const priceReason = price
    ? undefined
    : promotion === 'sale'
      ? 'promotion_requires_staff_confirmation'
      : promotion === 'staff_check'
        ? 'promotion_status_unverified'
        : 'retail_price_or_currency_unverified'
  const imageAvailable = /^https?:\\/\\//i.test(row.imageUrl.trim())

  return {
    status: 'matched',
    product: {
      sku: row.sku,
      name: row.name,
      description: row.description,
      category: row.category,
      variant: row.variant,
      stockStatus: stock,
      stockQuantity: stock === 'staff_check' ? undefined : stockQuantity,
      expiryStatus,
      expiryDate: normalizedExpiry?.display,
      priceStatus,
      priceReason,
      retailPrice: price?.price,
      currency: price?.currency,
      imageAvailable,
    },
  }
}
