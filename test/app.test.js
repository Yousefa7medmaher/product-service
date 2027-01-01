import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';

process.env.INTERNAL_SERVICE_KEY = 'test-key';
process.env.AUTH_SERVICE_URL = 'http://127.0.0.1:1'; // nothing listens here
const { default: app } = await import('../src/app.js');

let server, url;
before(() => new Promise((ok) => {
  server = app.listen(0, () => { url = `http://127.0.0.1:${server.address().port}`; ok(); });
}));
after(() => server.close());

const patch = (path, body, headers = {}) => fetch(url + path, {
  method: 'PATCH', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
});
const ID = '693cada6a3e069fe8f1bbe9a';

test('health is up without a database, ready is not', async () => {
  assert.equal((await fetch(`${url}/health`)).status, 200);
  const ready = await fetch(`${url}/ready`);
  assert.equal(ready.status, 503);
  assert.deepEqual(await ready.json(), { status: 'not_ready', mongo: false, redis: false });
});

test('metrics are exposed for Prometheus', async () => {
  assert.match(await (await fetch(`${url}/metrics`)).text(), /service="product-service"/);
});

test('changing stock needs a token or the service key', async () => {
  assert.equal((await patch(`/api/products/${ID}/decrease-stock`, { quantity: 1 })).status, 401);
  assert.equal((await patch(`/api/products/${ID}/decrease-stock`, { quantity: 1 }, { 'x-service-key': 'wrong' })).status, 401);
});

test('the service key gets in, and a bad quantity is refused', async () => {
  const res = await patch(`/api/products/${ID}/decrease-stock`, { quantity: -5 }, { 'x-service-key': 'test-key' });
  assert.equal(res.status, 400);
});

test('auth-service being down is a 503, not a 401', async () => {
  const res = await fetch(`${url}/api/products`, { method: 'POST', headers: { authorization: 'Bearer x' } });
  assert.equal(res.status, 503);
});
