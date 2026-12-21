export function calculateInvoice(lines) {
  // Round each discount in paise, matching record_invoice's per-line rounding.
  let totalPaise = 0
  let discountPaise = 0
  const items = lines.map(({ product, quantity, discount }) => {
    const units = Math.max(0, Number(quantity) || 0)
    const percent = Math.min(100, Math.max(0, Number(discount) || 0))
    const price = Number(product.selling_price)
    const gross = Math.round(price * 100) * units
    const reduction = Math.round(gross * percent / 100)
    totalPaise += gross - reduction
    discountPaise += reduction
    return {
      inventory_products: product, quantity: units, unit_price: price,
      discount: percent, lineTotal: (gross - reduction) / 100,
    }
  })
  return { items, total: totalPaise / 100, discountAmount: discountPaise / 100 }
}
