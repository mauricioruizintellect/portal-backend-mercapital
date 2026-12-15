const { test } = require('node:test');
const assert = require('node:assert/strict');
const { SalesforceTransport } = require('../dist/salesforce/transport');
const { SalesforcePortfolio } = require('../dist/salesforce/real');
const { mapping } = require('../dist/salesforce/mapping');
const { PostmarkMail } = require('../dist/mail/mail');
const { Config } = require('../dist/config');
const { randomBytes } = require('node:crypto');

const summary = {
  object: 'FixtureSummary',
  account: 'OwnerKey',
  cut: 'Snapshot',
  amount: 'Value',
  currency: 'Currency',
};
const position = {
  ...summary,
  object: 'FixturePosition',
  name: 'Label',
  instrument: 'Instrument',
  category: 'Class',
};
const config = {
  sf: {
    origin: 'https://fixture.my.salesforce.com',
    id: 'fixture',
    secret: 'fixture',
    version: 'v60.0',
    map: mapping(
      JSON.stringify({
        summary,
        position,
        classes: { fixedIncome: 'RF', equity: 'RV', cash: 'L' },
      }),
    ),
  },
};
const account = '000000000000001';
const cut = '2026-01-01T00:00:00.000Z';
const asJson = (value) => new Response(JSON.stringify(value), { status: 200 });
const page = (records) => asJson({ done: true, records });
const row = { OwnerKey: account, Snapshot: cut, Value: '15.50', Currency: 'USD' };
const api = () => new SalesforcePortfolio(config, new SalesforceTransport(config));

test('SOQL filtra cuenta en todas las lecturas, pagina y conserva el decimal original', async (t) => {
  const calls = [];
  t.mock.method(global, 'fetch', async (url, init) => {
    if (init.method === 'POST') return asJson({ access_token: 'temporary' });
    calls.push(url);
    const sql = url.searchParams.get('q');
    if (!sql)
      return page([{ ...row, Id: account, Class: 'RF', Instrument: 'B1', Label: 'Ejemplo' }]);
    assert.ok(sql.includes("OwnerKey = '" + account + "'"));
    if (sql.includes(summary.object))
      return new Response(
        '{"done":true,"records":[{"OwnerKey":"' +
          account +
          '","Snapshot":"' +
          cut +
          '","Value":9007199254740993.7500,"Currency":"USD"}]}',
      );
    return asJson({
      done: false,
      nextRecordsUrl: '/services/data/v60.0/query/fixture-1',
      records: [],
    });
  });
  const portfolio = await api().read(account, { limit: 2 });
  assert.equal(portfolio.total.amount, '9007199254740993.7500');
  assert.equal(portfolio.positions[0].category, 'fixedIncome');
  assert.equal(calls.length, 3);
});
test('429 reintenta solo lectura, redirección de paginación y datos cruzados fallan cerrados', async (t) => {
  let reads = 0,
    mode = 'limit';
  t.mock.method(global, 'fetch', async (_url, init) => {
    if (init.method === 'POST') return asJson({ access_token: 'temporary' });
    reads++;
    if (mode === 'limit')
      return new Response(null, { status: 429, headers: { 'Retry-After': '0' } });
    if (mode === 'cursor')
      return asJson({ done: false, records: [], nextRecordsUrl: 'https://other.example.test/' });
    return page([{ ...row, OwnerKey: 'OTHER' }]);
  });
  for (mode of ['limit', 'cursor', 'other-account']) {
    const before = reads;
    await assert.rejects(api().read(account, { limit: 5 }), /SALESFORCE_UNAVAILABLE/);
    assert.equal(reads - before, mode === 'limit' ? 2 : 1);
  }
});
test('fallo OAuth queda en 503 sin repetir POST', async (t) => {
  const call = t.mock.method(global, 'fetch', async () => new Response(null, { status: 503 }));
  await assert.rejects(api().read(account, { limit: 5 }), /SALESFORCE_UNAVAILABLE/);
  assert.equal(call.mock.callCount(), 1);
});
test('Postmark deshabilita tracking, usa fragmento temporal y controla rechazo', async (t) => {
  const msgs = [];
  const call = t.mock.method(global, 'fetch', async (url, init) => {
    assert.equal(url, 'https://api.postmarkapp.com/email');
    msgs.push(JSON.parse(init.body));
    return asJson({ ErrorCode: msgs.length === 3 ? 10 : 0 });
  });
  const mail = new PostmarkMail({
    postmark: { token: 'fixture', from: 'sender@example.test' },
    origins: ['https://portal.example.test'],
  });
  await mail.send('user@example.test', 'invite', 'fixture');
  await mail.send('user@example.test', 'otp', '123456');
  await assert.rejects(mail.send('user@example.test', 'recover', 'fixture'), /MAIL_UNAVAILABLE/);
  assert.ok(msgs[0].TextBody.includes('/auth/invite#token=fixture'));
  assert.equal(call.mock.callCount(), 3);
  for (const msg of msgs) {
    assert.equal(msg.TrackLinks, 'None');
    assert.equal(msg.TrackOpens, false);
  }
});
test('configuración de producción exige proveedores reales, HTTPS y BD local', () => {
  Object.assign(process.env, {
    NODE_ENV: 'production',
    MAIL_PROVIDER: 'mock',
    SALESFORCE_PROVIDER: 'mock',
    WEB_ORIGINS: 'https://portal.example.test',
    DATABASE_URL: 'postgresql://app@127.0.0.1/db',
    OTP_SECRET: randomBytes(32).toString('hex'),
  });
  assert.throws(() => new Config(), /simulado/);
  process.env.DATABASE_URL = 'postgresql://app@remote.example.test/db';
  assert.throws(() => new Config(), /DATABASE_URL/);
  process.env.WEB_ORIGINS = 'http://localhost';
  assert.throws(() => new Config(), /Origen/);
});

test('PDF se transmite por chunks y se interrumpe al superar 8 MiB aun sin Content-Length', async () => {
  const { statementPdf, maxPdfBytes } = require('../dist/documents/pdf');
  const headers = { 'Content-Type': 'application/pdf' };
  const pdf = await statementPdf(new Response('%PDF-fixture', { headers }));
  assert.equal(Buffer.concat(await Array.fromAsync(pdf)).toString(), '%PDF-fixture');
  await assert.rejects(
    statementPdf(
      new Response(null, { headers: { ...headers, 'Content-Length': String(maxPdfBytes + 1) } }),
    ),
    /DOCUMENT_UNAVAILABLE/,
  );
  let canceled = false;
  const chunks = new ReadableStream({
    pull(c) {
      c.enqueue(new Uint8Array(1024 * 1024));
    },
    cancel() {
      canceled = true;
    },
  });
  const oversized = await statementPdf(new Response(chunks, { headers }));
  await assert.rejects(async () => {
    for await (const _chunk of oversized) {
    }
  }, /DOCUMENT_UNAVAILABLE/);
  assert.equal(canceled, true);
});
