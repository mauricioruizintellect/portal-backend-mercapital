const { test } = require('node:test');
const assert = require('node:assert/strict');
const { SalesforceRequests } = require('../dist/requests/real');
const { SalesforceTransport } = require('../dist/salesforce/transport');
const account = '001Su00000AbCdEIAV',
  user = 'a3440528-247f-4489-8858-553c7b2f672e',
  key = '6e5dfd3a-5888-4be2-b2e9-1184a3d94356';
const body = {
  requestType: 'Otras solicitudes',
  detail: 'Sintético',
  orderIds: [],
};
const id = '500000000000001AAA';
const api = (read, post) =>
  new SalesforceRequests({
    authorize: async () => 'temporary',
    apexGet: read,
    apexPost: post,
  });
test('servicio: contrato de opciones conserva decimales exactos y nulos', async () => {
  const data = {
    accountId: account,
    ordenes: [
      {
        id: 'a02000000000001AAA',
        codigo: 'DEMO',
        emisor: null,
        tipoValor: null,
        monto: '9007199254740993.75',
        fechaRegistro: '2026-06-15',
      },
    ],
  };
  const source = api(async () => data);
  const value = await source.options(account);
  assert.deepEqual(value.recentInvestments[0].amount, {
    amount: '9007199254740993.75',
    currency: 'USD',
  });
  assert.equal(value.recentInvestments[0].issuer, null);
  for (const patch of [
    { accountId: '001000000000001AAA' },
    { ordenes: [...data.ordenes, ...data.ordenes] },
    { ordenes: [{ ...data.ordenes[0], monto: 100 }] },
  ]) {
    await assert.rejects(
      api(async () => ({ ...data, ...patch })).options(account),
      /SALESFORCE_UNAVAILABLE/,
    );
  }
});
test('servicio: creación y conciliación transportan identidad y hash; rechazan respuesta ajena', async () => {
  let submitted;
  const source = api(
    async (_token, _path, params) => {
      assert.equal(params.userId, user);
      assert.match(params.payloadHash, /^[a-f0-9]{64}$/);
      return { accountId: account, userId: user, requestId: id };
    },
    async (_token, _path, value) => {
      submitted = value;
      return { accountId: account, userId: user, requestId: id };
    },
  );
  assert.equal(await source.create(account, user, key, body), id);
  assert.equal(submitted.userId, user);
  assert.equal(submitted.key, key);
  assert.match(submitted.payloadHash, /^[a-f0-9]{64}$/);
  assert.equal(await source.reconcile(account, user, key, body), id);
  for (const patch of [
    { userId: 'other' },
    { accountId: '001000000000001AAA' },
    { requestId: 'invalid' },
  ]) {
    await assert.rejects(
      api(async () => ({ accountId: account, userId: user, requestId: id, ...patch })).reconcile(
        account,
        user,
        key,
        body,
      ),
      /SALESFORCE_UNAVAILABLE/,
    );
  }
  assert.equal(
    await api(async () => ({ accountId: account, userId: user, requestId: null })).reconcile(
      account,
      user,
      key,
      body,
    ),
    null,
  );
});
test('servicio: POST Salesforce no se reintenta tras fallo de red', async (t) => {
  let calls = 0;
  t.mock.method(global, 'fetch', async () => {
    calls++;
    throw new TypeError('network');
  });
  const transport = new SalesforceTransport({
    sf: { origin: 'https://fixture.my.salesforce.com' },
  });
  await assert.rejects(
    transport.apexPost({origin:'https://fixture.my.salesforce.com',accessToken:'temporary'}, '/mercapital/v1/servicio-cliente', {}),
    /SALESFORCE_UNAVAILABLE/,
  );
  assert.equal(calls, 1);
});
