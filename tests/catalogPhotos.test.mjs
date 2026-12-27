import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { products } from '../src/lib/products.ts';

test('each current supplier-catalog item has its own mounted JPEG', () => {
  const src = readFileSync(new URL('../src/pages/OrderPage.tsx', import.meta.url), 'utf8');
  const block = src.match(/const LOCAL_PRODUCT_IMAGES = new Set\(\[([\s\S]*?)\]\)/)?.[1];
  assert.ok(block, 'photo registry exists');
  const ids = new Set([...block.matchAll(/'([^']+)'/g)].map(match => match[1]));
  for (const product of products) {
    assert.ok(ids.has(product.id), product.id + ' not registered');
    const image = readFileSync(new URL('../public/products-ultra/' + product.id + '.jpg', import.meta.url));
    assert.ok(image.length > 1000 && image[0] === 0xff && image[1] === 0xd8 && image.at(-2) === 0xff && image.at(-1) === 0xd9, product.id + ' is not a JPEG');
  }
});
