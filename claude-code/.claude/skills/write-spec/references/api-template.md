# API template

The names are made up. Take folders, file names, helpers and import paths from the project.

Check in this order: status code, the fields of the response, saved data (read it back with a GET). One named check per field, so that the report shows each with its expected and actual value.

## Spec: one file per endpoint
```ts
// tests/api/create-order.spec.ts
import { test, expect } from '../../support/fixtures';

test.describe('POST /api/orders', {
  tag: '@API',
  annotation: [
    { type: 'Requirement', description: 'REQ-2/AC1' },
    { type: 'Precondition', description: 'Product has 5 in stock' },
  ],
}, () => {
  test('API-ORDER-001: Verify the order is created when the product is in stock', { tag: '@high' }, async ({ ordersAs, createProduct, deleteOrderLater }) => {
    const orders = await ordersAs('customer');
    const product = await test.step('Precondition: create a product with 5 in stock', () => createProduct({ stock: 5 }));

    const order = await test.step('Send POST /api/orders with quantity 2', async () => {
      const response = await orders.create({ productId: product.id, quantity: 2 });
      expect(response.status(), 'Status code').toBe(201);
      const body = await response.json();
      deleteOrderLater(body.id);
      expect(body.productId, 'productId').toBe(product.id);
      expect(body.quantity, 'quantity').toBe(2);
      expect(body.status, 'status').toBe('NEW');
      return body;
    });

    await test.step('Send GET /api/orders/{id}', async () => {
      const response = await orders.get(order.id);
      expect(response.status(), 'Status code').toBe(200);
      const saved = await response.json();
      expect(saved.quantity, 'quantity').toBe(2);
      expect(saved.status, 'status').toBe('NEW');
    });
  });

  // Cases that differ only in data
  for (const { id, quantity, when } of [
    { id: 'API-ORDER-002', quantity: 0, when: 'the quantity is 0' },
    { id: 'API-ORDER-003', quantity: 6, when: 'the quantity is more than the stock' },
  ]) {
    test(`${id}: Verify the order is refused when ${when}`, { tag: '@medium' }, async ({ ordersAs, createProduct }) => {
      const orders = await ordersAs('customer');
      const product = await test.step('Precondition: create a product with 5 in stock', () => createProduct({ stock: 5 }));

      await test.step(`Send POST /api/orders with quantity ${quantity}`, async () => {
        const response = await orders.create({ productId: product.id, quantity });
        expect(response.status(), 'Status code').toBe(400);
        expect((await response.json()).error, 'error').toBe('INVALID_QUANTITY');
      });

      await test.step('Send GET /api/orders for the product', async () => {
        const response = await orders.list(product.id);
        expect(await response.json(), 'Saved orders').toHaveLength(0);
      });
    });
  }

  test('API-ORDER-004: Verify the order is refused when no token is sent', { tag: '@high' }, async ({ ordersAs, createProduct }) => {
    const orders = await ordersAs('nobody');
    const product = await test.step('Precondition: create a product with 5 in stock', () => createProduct({ stock: 5 }));

    await test.step('Send POST /api/orders without a token', async () => {
      const response = await orders.create({ productId: product.id, quantity: 1 });
      expect(response.status(), 'Status code').toBe(401);
    });
  });
});
```

## Client: sends the request and returns the raw response, no checks
```ts
// clients/OrderClient.ts
import type { APIRequestContext } from '@playwright/test';

export class OrderClient {
  constructor(private readonly request: APIRequestContext) {}

  create(data: { productId: string; quantity: number }) {
    return this.request.post('/api/orders', { data });
  }

  get(id: string) {
    return this.request.get(`/api/orders/${id}`);
  }

  list(productId: string) {
    return this.request.get('/api/orders', { params: { productId } });
  }
}
```

## Fixtures: sign-in, preconditions and cleanup
```ts
// support/fixtures.ts
import { test as base, expect, type APIRequestContext } from '@playwright/test';
import { OrderClient } from '../clients/OrderClient';
import { tokenOf } from './login'; // the project's own login helper

type Product = { id: string; stock: number };
type Fixtures = {
  ordersAs: (role: 'customer' | 'nobody') => Promise<OrderClient>;
  createProduct: (data: { stock: number }) => Promise<Product>;
  deleteOrderLater: (id: string) => void;
};

export const test = base.extend<Fixtures>({
  ordersAs: async ({ playwright, baseURL }, use) => {
    const contexts: APIRequestContext[] = [];
    await use(async role => {
      const extraHTTPHeaders = role === 'nobody' ? undefined : { Authorization: `Bearer ${await tokenOf(role)}` };
      const context = await playwright.request.newContext({ baseURL, extraHTTPHeaders });
      contexts.push(context);
      return new OrderClient(context);
    });
    for (const context of contexts) await context.dispose();
  },

  createProduct: async ({ request }, use) => {
    const ids: string[] = [];
    await use(async data => {
      const response = await request.post('/api/products', { data });
      expect(response.status(), 'Create the product').toBe(201);
      const product: Product = await response.json();
      ids.push(product.id);
      return product;
    });
    for (const id of ids) await request.delete(`/api/products/${id}`);
  },

  deleteOrderLater: async ({ request }, use) => {
    const ids: string[] = [];
    await use(id => { ids.push(id); });
    for (const id of ids) await request.delete(`/api/orders/${id}`);
  },
});
export { expect };
```
