export interface OrderItemPayload {
  productId: string;
  quantity: number;
}

function isOrderItemPayload(value: unknown): value is OrderItemPayload {
  return typeof value === 'object' && value !== null &&
    'productId' in value && typeof value.productId === 'string' && value.productId.trim().length > 0 &&
    'quantity' in value && typeof value.quantity === 'number' && Number.isInteger(value.quantity) && value.quantity > 0;
}

export function validateOrderItems(value: unknown): OrderItemPayload[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > 100 || !value.every(isOrderItemPayload)) {
    return null;
  }

  const items = value.map((item) => ({ ...item, productId: item.productId.trim() }));
  return new Set(items.map((item) => item.productId)).size === items.length ? items : null;
}
