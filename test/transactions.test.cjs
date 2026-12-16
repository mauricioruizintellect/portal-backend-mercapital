const { test } = require('node:test');
const assert = require('node:assert/strict');
const { SalesforceTransactions } = require('../dist/transactions/real');
const { SalesforceTransport } = require('../dist/salesforce/transport');
const account = '001Su00000AbCdEIAV',
  order = 'a02000000000001AAA';
const row = {
  ordenId: order,
  codigo: 'DEMO-1',
  fechaOrden: '2026-06-15',
  tipo: 'Compra',
  tipoValor: 'Acción',
  emisor: 'Emisor Alfa',
  valorNominal: '100.00',
};
const summary = {
  accountId: account,
  ordenes: [row, { ...row, ordenId: 'a02000000000002AAA', tipo: 'Venta' }],
  totalValorNominal: '200.00',
};
const details = {
  accountId: account,
  orderId: order,
  codigo: 'DEMO-1',
  fecha: '2026-06-15T12:00:00.000Z',
  tipo: 'Compra',
  mercado: 'Mercado Local',
  emisor: 'Emisor Alfa',
  cantidad: null,
  precio: '2.50000000000000000001',
  rendimiento: null,
  tasa: null,
  fechaVencimiento: null,
  valorEfectivo: '9007199254740993.75',
  totalOperacion: '100.00',
  numeroFactura: null,
  porcentajeComisionBolsa: null,
  comisionBolsa: null,
  porcentajeComisionCasa: null,
  comisionCasa: null,
};
function setup(t, data, status = 200) {
  const calls = [];
  t.mock.method(global, 'fetch', async (url, init) => {
    if (init.method === 'POST') return new Response(JSON.stringify({ access_token: 'temporary' }));
    calls.push(url);
    return new Response(JSON.stringify(data), { status });
  });
  return {
    calls,
    source: new SalesforceTransactions(
      new SalesforceTransport({
        sf: { origin: 'https://fixture.my.salesforce.com', id: 'fixture', secret: 'fixture' },
      }),
    ),
  };
}
const query = { page: 1, pageSize: 1 };
test('operaciones: filtros y paginación conservan el total de origen', async (t) => {
  const { source, calls } = setup(t, summary);
  const first = await source.list(account, query);
  assert.equal(first.orders.length, 1);
  assert.equal(first.totalFilteredOrders, 2);
  assert.equal((await source.list(account, { ...query, page: 2 })).orders[0].type, 'Venta');
  const filtered = await source.list(account, {
    ...query,
    type: 'Compra',
    from: '2026-01-01',
    to: '2026-12-31',
  });
  assert.equal(filtered.totalFilteredOrders, 1);
  assert.equal(filtered.sourceTotalNominalValue.amount, '200.00');
  assert.deepEqual([...calls[0].searchParams.keys()], ['accountId']);
});
test('operaciones: detalle de cuenta y orden exactos, nulos y precisión', async (t) => {
  const { source, calls } = setup(t, details);
  const result = await source.detail(account, order);
  assert.equal(result.quantity, null);
  assert.equal(result.price, '2.50000000000000000001');
  assert.deepEqual(result.effectiveValue, { amount: '9007199254740993.75', currency: 'USD' });
  assert.equal(calls[0].searchParams.get('orderId'), order);
});
test('operaciones: vacío es válido y el tope de origen se indica explícitamente', async (t) => {
  const { source } = setup(t, { ...summary, ordenes: [], totalValorNominal: '0.00' });
  assert.deepEqual((await source.list(account, query)).orders, []);
  const rows = Array.from({ length: 500 }, (_, i) => ({
    ...row,
    ordenId: 'a02' + String(i).padStart(12, '0'),
  }));
  const capped = setup(t, { ...summary, ordenes: rows }).source;
  assert.equal((await capped.list(account, query)).sourceLimitReached, true);
});
test('operaciones: respuestas ajenas, duplicadas o inválidas se rechazan', async (t) => {
  for (const patch of [
    { accountId: '001000000000000AAA' },
    { ordenes: [row, row] },
    { ordenes: null },
    { ordenes: [{ ...row, fechaOrden: '2026-02-30' }] },
    { totalValorNominal: 'invalid' },
  ]) {
    await assert.rejects(
      setup(t, { ...summary, ...patch }).source.list(account, query),
      /SALESFORCE_UNAVAILABLE/,
    );
  }
  for (const patch of [
    { orderId: 'a02000000000002AAA' },
    { fecha: '2026-02-30T12:00:00Z' },
    { cantidad: 'invalid' },
    { comisionBolsa: undefined },
  ]) {
    await assert.rejects(
      setup(t, { ...details, ...patch }).source.detail(account, order),
      /SALESFORCE_UNAVAILABLE/,
    );
  }
  await assert.rejects(
    setup(t, { code: 'ORDER_NOT_FOUND' }, 404).source.detail(account, order),
    /ORDER_NOT_FOUND/,
  );
});
