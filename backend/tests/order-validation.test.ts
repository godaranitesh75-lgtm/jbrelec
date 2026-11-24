import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateOrderItems } from '../src/services/orderValidation.js';

test('accepts distinct products with positive integer quantities', () => {
  assert.deepEqual(validateOrderItems([
    { productId: ' product-1 ', quantity: 2 },
    { productId: 'product-2', quantity: 1 },
  ]), [
    { productId: 'product-1', quantity: 2 },
    { productId: 'product-2', quantity: 1 },
  ]);
});

test('rejects empty, duplicate, malformed, and oversized order item lists', () => {
  assert.equal(validateOrderItems([]), null);
  assert.equal(validateOrderItems([{ productId: 'p1', quantity: 0 }]), null);
  assert.equal(validateOrderItems([{ productId: 'p1', quantity: 1.5 }]), null);
  assert.equal(validateOrderItems([{ productId: 'p1', quantity: 1 }, { productId: 'p1', quantity: 2 }]), null);
  assert.equal(validateOrderItems(Array.from({ length: 101 }, (_, index) => ({ productId: `p${index}`, quantity: 1 }))), null);
});
