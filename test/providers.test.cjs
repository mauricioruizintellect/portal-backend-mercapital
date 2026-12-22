const { test } = require('node:test');
const assert = require('node:assert/strict');
const { SalesforceTransport } = require('../dist/salesforce/transport');
const { SalesforcePortfolio } = require('../dist/salesforce/real');
const { PostmarkMail } = require('../dist/mail/mail');
const { Config } = require('../dist/config');
const { randomBytes } = require('node:crypto');

const config = {
  sf: { origin: 'https://fixture.my.salesforce.com', id: 'fixture', secret: 'fixture' },
};
const account15 = '001Su00000AbCdE';
const account18 = '001Su00000AbCdEIAV';
const asJson = (value, status = 200) => new Response(JSON.stringify(value), { status });
const series = (label, valor) => [{ etiqueta: label, valor }];
const apex = {
  accountId: account18,
  fechaCorte: '2026-06-15',
  capitalInvertido: '300.00',
  liquidezDisponible: '13.00',
  montoTotal: '313.00',
  rendimientoPonderado: '6.80',
  porTipo: series('Bono', '100.00'),
  porPlazo: series('Renta Fija Corto Plazo', '40.00'),
  porEmisor: series('Emisor Alfa (EA)', '100.00'),
  porSector: [],
};
const api = () => new SalesforcePortfolio(new SalesforceTransport(config));
// Simula token + ruta Apex. `reply` decide la respuesta de la clase REST.
function salesforce(t, reply) {
  const calls = [];
  t.mock.method(global, 'fetch', async (url, init) => {
    if (init.method === 'POST') return asJson({ access_token: 'temporary' });
    calls.push({ url, init });
    return reply(calls.length);
  });
  return calls;
}

test('resumen Apex: envía solo accountId, conserva decimales como texto y fija USD', async (t) => {
  const calls = salesforce(t, () => new Response(JSON.stringify({ ...apex, montoTotal: 313.5 })));
  const result = await api().summary(account15);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url.pathname, '/services/apexrest/mercapital/v1/portafolio/resumen');
  assert.deepEqual([...calls[0].url.searchParams.keys()], ['accountId']);
  assert.equal(calls[0].init.headers.Authorization, 'Bearer temporary');
  assert.deepEqual(result.totalAmount, { amount: '313.5', currency: 'USD' });
  assert.deepEqual(result.capitalInvested, { amount: '300.00', currency: 'USD' });
  assert.equal(result.weightedYieldPercent, '6.80');
  assert.equal(result.cutDate, '2026-06-15');
  assert.deepEqual(result.byType, [
    { label: 'Bono', amount: { amount: '100.00', currency: 'USD' } },
  ]);
  assert.deepEqual(result.bySector, []);
});
test('resumen Apex: rendimiento nulo se conserva y no se inventa un cero', async (t) => {
  salesforce(t, () => asJson({ ...apex, rendimientoPonderado: null }));
  assert.equal((await api().summary(account18)).weightedYieldPercent, null);
});
test('resumen Apex: 404 PORTFOLIO_NO_DATA llega como dato de negocio', async (t) => {
  salesforce(t, () => asJson({ code: 'PORTFOLIO_NO_DATA' }, 404));
  await assert.rejects(api().summary(account18), /PORTFOLIO_NO_DATA/);
  salesforce(t, () => asJson([{ errorCode: 'NOT_FOUND' }], 404));
  await assert.rejects(api().summary(account18), /SALESFORCE_UNAVAILABLE/);
});
test('resumen Apex: 400, 401, 403 y 500 se ocultan como 503 sin reintentar', async (t) => {
  for (const status of [400, 401, 403, 500]) {
    const calls = salesforce(t, () => asJson({ code: 'PORTFOLIO_INTERNAL_ERROR' }, status));
    await assert.rejects(api().summary(account18), /SALESFORCE_UNAVAILABLE/);
    assert.equal(calls.length, 1);
    t.mock.restoreAll();
  }
});
test('resumen Apex: 429 reintenta una vez la lectura', async (t) => {
  const calls = salesforce(t, (n) =>
    n === 1 ? new Response(null, { status: 429, headers: { 'Retry-After': '0' } }) : asJson(apex),
  );
  assert.equal((await api().summary(account18)).accountId, account18);
  assert.equal(calls.length, 2);
});
test('resumen Apex: cuenta ajena o respuesta malformada fallan cerrado', async (t) => {
  const bad = [
    { accountId: '001Su00000ZzZzZAAA' },
    { fechaCorte: '2026-02-31' },
    { fechaCorte: '2026-13-40' },
    { fechaCorte: '15/06/2026' },
    { montoTotal: 'abc' },
    { capitalInvertido: null },
    { rendimientoPonderado: true },
    { porTipo: null },
    { porSector: [{ etiqueta: 'X', valor: 'NaN' }] },
    { porEmisor: [{ valor: '1.00' }] },
  ];
  for (const patch of bad) {
    salesforce(t, () => asJson({ ...apex, ...patch }));
    await assert.rejects(api().summary(account18), /SALESFORCE_UNAVAILABLE/, JSON.stringify(patch));
    t.mock.restoreAll();
  }
  salesforce(t, () => asJson([apex]));
  await assert.rejects(api().summary(account18), /SALESFORCE_UNAVAILABLE/);
});
test('resumen Apex: Id inválido no llama a Salesforce', async (t) => {
  const calls = salesforce(t, () => asJson(apex));
  await assert.rejects(api().summary("DEMO-A' OR 1=1"), /SALESFORCE_UNAVAILABLE/);
  assert.equal(calls.length, 0);
});
test('un Id de 15 caracteres se compara con el de 18 que devuelve Salesforce', async (t) => {
  salesforce(t, () => asJson({ ...apex, accountId: account15 + 'AAA' }));
  await assert.rejects(api().summary(account15), /SALESFORCE_UNAVAILABLE/);
});
const bond = (patch = {}) => ({
  emisor: 'Emisor Alfa',
  fechaCompra: '2026-03-10',
  fechaVencimiento: '2027-06-10',
  tipo: 'BON',
  rendimiento: '8.00',
  valorNominal: '60.00',
  memoUrl: null,
  ...patch,
});
const fixedIncome = {
  accountId: account18,
  fechaCorte: '2026-06-15',
  inversiones: [bond(), bond({ fechaCompra: '2026-02-10', valorNominal: '50.00' })],
  totalValorNominal: '110.00',
  rendimientoPonderado: '9.0344827586206896551724137931034',
};

test('renta fija: llama a su ruta, conserva el orden y los decimales largos como texto', async (t) => {
  const calls = salesforce(t, () => asJson(fixedIncome));
  const result = await api().fixedIncome(account15);
  assert.equal(calls[0].url.pathname, '/services/apexrest/mercapital/v1/portafolio/renta-fija');
  assert.deepEqual([...calls[0].url.searchParams.keys()], ['accountId']);
  assert.equal(result.cutDate, '2026-06-15');
  assert.deepEqual(result.totalNominalValue, { amount: '110.00', currency: 'USD' });
  assert.equal(result.weightedYieldPercent, '9.0344827586206896551724137931034');
  assert.deepEqual(
    result.investments.map((i) => i.purchaseDate),
    ['2026-03-10', '2026-02-10'],
  );
  assert.deepEqual(result.investments[0].nominalValue, { amount: '60.00', currency: 'USD' });
  assert.equal(result.investments[0].yieldPercent, '8.00');
});
test('renta fija: nulos de origen se conservan, lista vacía es válida', async (t) => {
  salesforce(t, () =>
    asJson({
      ...fixedIncome,
      inversiones: [
        bond({
          emisor: null,
          fechaCompra: null,
          tipo: null,
          rendimiento: null,
          valorNominal: null,
        }),
      ],
      rendimientoPonderado: null,
    }),
  );
  const [row] = (await api().fixedIncome(account18)).investments;
  assert.deepEqual(row, {
    issuer: null,
    purchaseDate: null,
    maturityDate: '2027-06-10',
    type: null,
    yieldPercent: null,
    nominalValue: null,
    memoUrl: null,
  });
  salesforce(t, () => asJson({ ...fixedIncome, inversiones: [], totalValorNominal: '0.00' }));
  const empty = await api().fixedIncome(account18);
  assert.deepEqual(empty.investments, []);
  assert.deepEqual(empty.totalNominalValue, { amount: '0.00', currency: 'USD' });
});
test('renta fija: solo se publican enlaces https de memo financiero', async (t) => {
  const links = {
    'https://example.test/memo.pdf': 'https://example.test/memo.pdf',
    'http://example.test/memo.pdf': null,
    'javascript:alert(1)': null,
    'no es una url': null,
    '': null,
  };
  for (const [input, expected] of Object.entries(links)) {
    salesforce(t, () => asJson({ ...fixedIncome, inversiones: [bond({ memoUrl: input })] }));
    assert.equal((await api().fixedIncome(account18)).investments[0].memoUrl, expected, input);
    t.mock.restoreAll();
  }
});
test('renta fija: cuenta ajena, 404 de negocio y respuesta malformada', async (t) => {
  salesforce(t, () => asJson({ code: 'PORTFOLIO_NO_DATA' }, 404));
  await assert.rejects(api().fixedIncome(account18), /PORTFOLIO_NO_DATA/);
  t.mock.restoreAll();
  const bad = [
    { accountId: '001Su00000ZzZzZAAA' },
    { fechaCorte: null },
    { inversiones: null },
    { inversiones: ['x'] },
    { inversiones: [bond({ valorNominal: 'abc' })] },
    { inversiones: [bond({ fechaCompra: '2026-13-40' })] },
    { inversiones: [bond({ rendimiento: undefined })] },
    { totalValorNominal: null },
    { rendimientoPonderado: 'NaN' },
  ];
  for (const patch of bad) {
    salesforce(t, () => asJson({ ...fixedIncome, ...patch }));
    await assert.rejects(
      api().fixedIncome(account18),
      /SALESFORCE_UNAVAILABLE/,
      JSON.stringify(patch),
    );
    t.mock.restoreAll();
  }
});
test('fallo OAuth queda en 503 sin repetir POST', async (t) => {
  const call = t.mock.method(global, 'fetch', async () => new Response(null, { status: 503 }));
  await assert.rejects(api().summary(account18), /SALESFORCE_UNAVAILABLE/);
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
test('configuración de producción conserva loopback y limita Docker a la BD y al proxy autorizados', () => {
  const values = {
    NODE_ENV: 'production',
    DEPLOYMENT_TARGET: 'host',
    MAIL_PROVIDER: 'postmark',
    POSTMARK_TOKEN: 'fixture',
    MAIL_FROM: 'sender@example.test',
    SALESFORCE_PROVIDER: 'real',
    SALESFORCE_ADMIN_PROVIDER: 'real',
    SF_ORIGIN: 'https://fixture.my.salesforce.com',
    SF_CLIENT_ID: 'fixture',
    SF_CLIENT_SECRET: 'fixture',
    WEB_ORIGINS: 'https://portal.example.test',
    DATABASE_URL: 'postgresql://app@127.0.0.1/db',
    OTP_SECRET: randomBytes(32).toString('hex'),
    TRUSTED_PROXY_IP: '',
  };
  const previous = Object.fromEntries(Object.keys(values).map((key) => [key, process.env[key]]));
  try {
    Object.assign(process.env, values);
    assert.equal(new Config().listenHost, '127.0.0.1');
    assert.equal(new Config().trustProxy, 'loopback');

    process.env.MAIL_PROVIDER = 'mock';
    assert.throws(() => new Config(), /simulado/);
    process.env.MAIL_PROVIDER = 'postmark';
    process.env.SALESFORCE_ADMIN_PROVIDER = 'mock';
    assert.throws(() => new Config(), /simulado/);
    process.env.SALESFORCE_ADMIN_PROVIDER = 'real';
    process.env.DATABASE_URL = 'postgresql://app@remote.example.test/db';
    assert.throws(() => new Config(), /DATABASE_URL/);
    process.env.DATABASE_URL = 'postgresql://app@database/db';
    assert.throws(() => new Config(), /DATABASE_URL/);
    process.env.DEPLOYMENT_TARGET = 'docker';
    assert.throws(() => new Config(), /TRUSTED_PROXY_IP/);

    process.env.TRUSTED_PROXY_IP = '172.30.0.10';
    const config = new Config();
    assert.equal(config.listenHost, '0.0.0.0');
    assert.equal(config.trustProxy, '172.30.0.10');
    const express = require('express')();
    express.set('trust proxy', config.trustProxy);
    const trusted = express.get('trust proxy fn');
    assert.equal(trusted('172.30.0.10', 0), true);
    assert.equal(trusted('172.30.0.11', 0), false);
    assert.equal(trusted('127.0.0.1', 0), false);
    for (const invalid of ['true', '172.30.0.0/24', 'loopback', '172.30.0.10,172.30.0.11']) {
      process.env.TRUSTED_PROXY_IP = invalid;
      assert.throws(() => new Config(), /TRUSTED_PROXY_IP/);
    }
    process.env.TRUSTED_PROXY_IP = '172.30.0.10';
    for (const invalid of [
      'postgresql://app@remote.example.test/db',
      'postgresql://app@localhost/db',
      'postgresql://app@database/db?options=unsafe',
    ]) {
      process.env.DATABASE_URL = invalid;
      assert.throws(() => new Config(), /DATABASE_URL/);
    }
    process.env.DATABASE_URL = 'postgresql://app@database/db';
    process.env.WEB_ORIGINS = 'http://localhost';
    assert.throws(() => new Config(), /Origen/);

    Object.assign(process.env, {
      NODE_ENV: 'development',
      MAIL_PROVIDER: 'mock',
      SALESFORCE_PROVIDER: 'mock',
      SALESFORCE_ADMIN_PROVIDER: 'mock',
      TRUSTED_PROXY_IP: '',
    });
    assert.equal(new Config().listenHost, '0.0.0.0');
    assert.equal(new Config().trustProxy, false);
    process.env.DEPLOYMENT_TARGET = 'unknown';
    assert.throws(() => new Config(), /DEPLOYMENT_TARGET/);
    delete process.env.DEPLOYMENT_TARGET;
    assert.equal(new Config().listenHost, '127.0.0.1');
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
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

const equity = {
  accountId: account18,
  resumen: {
    fechaCorte: '2026-06-15',
    totalValorEfectivo: '200.00',
    porEmisor: [
      {
        emisor: 'Emisor Delta',
        memoUrl: 'https://example.test/boletin',
        precioMercadoMax: '20.00',
        valorEfectivoTotal: '200.00',
        cantidadTotal: '10.00',
      },
    ],
  },
  detalle: {
    fechaCorte: '2026-06-15',
    totalValorEfectivo: '200.00',
    inversiones: [
      {
        emisor: 'Emisor Delta',
        fechaCompra: '2026-04-10',
        tipo: 'ACC',
        precioCompra: '18.00',
        precioMercado: '20.00',
        cantidad: '10.00',
        valorEfectivo: '200.00',
        memoUrl: null,
      },
    ],
  },
};
test('renta variable: un GET, ambos bloques, precisión y cantidades sin moneda', async (t) => {
  const calls = salesforce(t, () => asJson(equity));
  const result = await api().equity(account15);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url.pathname, '/services/apexrest/mercapital/v1/portafolio/renta-variable');
  assert.equal(result.summary.byIssuer[0].totalQuantity, '10.00');
  assert.deepEqual(result.detail.investments[0].purchasePrice, {
    amount: '18.00',
    currency: 'USD',
  });
  assert.equal(result.summary.byIssuer[0].memoUrl, 'https://example.test/boletin');
});
test('renta variable: nulos, enlaces inseguros y listas vacías conservan significado', async (t) => {
  salesforce(t, () =>
    asJson({
      ...equity,
      detalle: {
        ...equity.detalle,
        inversiones: [
          {
            emisor: null,
            fechaCompra: null,
            tipo: null,
            precioCompra: null,
            precioMercado: null,
            cantidad: null,
            valorEfectivo: null,
            memoUrl: 'javascript:alert(1)',
          },
        ],
      },
    }),
  );
  const row = (await api().equity(account18)).detail.investments[0];
  assert.ok(Object.values(row).every((v) => v === null));
  salesforce(t, () =>
    asJson({
      ...equity,
      resumen: { ...equity.resumen, porEmisor: [], totalValorEfectivo: '0.00' },
      detalle: { ...equity.detalle, inversiones: [], totalValorEfectivo: '0.00' },
    }),
  );
  assert.deepEqual((await api().equity(account18)).summary.byIssuer, []);
});
test('renta variable: respuesta cruzada, cortes distintos y datos inválidos fallan cerrados', async (t) => {
  for (const patch of [
    { accountId: '001000000000000AAA' },
    { resumen: null },
    { detalle: { ...equity.detalle, fechaCorte: '2026-06-14' } },
    { detalle: { ...equity.detalle, fechaCorte: '2026-13-40' } },
    { detalle: { ...equity.detalle, inversiones: [null] } },
    { resumen: { ...equity.resumen, totalValorEfectivo: 'error' } },
    { resumen: { ...equity.resumen, porEmisor: [{}] } },
  ]) {
    salesforce(t, () => asJson({ ...equity, ...patch }));
    await assert.rejects(api().equity(account18), /SALESFORCE_UNAVAILABLE/);
  }
  salesforce(t, () => asJson({ code: 'PORTFOLIO_NO_DATA' }, 404));
  await assert.rejects(api().equity(account18), /PORTFOLIO_NO_DATA/);
});

const liquidity = {
  accountId: account18,
  fechaCorte: '2026-06-15',
  movimientos: [
    {
      fecha: '2026-06-15',
      descripcion: 'Primero',
      saldoAnterior: '10.00',
      debito: '2.00',
      credito: '5.00',
      liquidezDisponible: '13.00',
    },
    {
      fecha: '2026-06-15',
      descripcion: 'Segundo',
      saldoAnterior: '20.00',
      debito: '4.00',
      credito: null,
      liquidezDisponible: '16.00',
    },
  ],
  totalDebito: '6.00',
  totalCredito: '5.00',
  totalLiquidezDisponible: '9.00',
};
test('liquidez: conserva orden, nulos y cierre distinto del saldo de la última fila', async (t) => {
  const calls = salesforce(t, () => asJson(liquidity));
  const result = await api().liquidity(account15);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url.pathname, '/services/apexrest/mercapital/v1/portafolio/liquidez');
  assert.deepEqual([...calls[0].url.searchParams.keys()], ['accountId']);
  assert.deepEqual(
    result.movements.map((r) => r.description),
    ['Primero', 'Segundo'],
  );
  assert.equal(result.movements[1].credit, null);
  assert.equal(result.movements[1].availableLiquidity.amount, '16.00');
  assert.deepEqual(result.totalAvailableLiquidity, { amount: '9.00', currency: 'USD' });
});
test('liquidez: corte vacío es válido y conserva cifras grandes sin redondear', async (t) => {
  salesforce(t, () =>
    asJson({ ...liquidity, movimientos: [], totalLiquidezDisponible: '9007199254740993.7500' }),
  );
  const result = await api().liquidity(account18);
  assert.deepEqual(result.movements, []);
  assert.equal(result.totalAvailableLiquidity.amount, '9007199254740993.7500');
});
test('liquidez: errores de cuenta, fechas, movimientos y totales quedan controlados', async (t) => {
  for (const patch of [
    { accountId: '001000000000000AAA' },
    { fechaCorte: '2026-02-30' },
    { movimientos: null },
    { movimientos: [null] },
    { movimientos: [{ ...liquidity.movimientos[0], fecha: '2026-13-01' }] },
    { movimientos: [{ ...liquidity.movimientos[0], debito: 'invalid' }] },
    { movimientos: [{ ...liquidity.movimientos[0], liquidezDisponible: null }] },
    { totalCredito: null },
    { totalDebito: 'invalid' },
    { totalLiquidezDisponible: undefined },
  ]) {
    salesforce(t, () => asJson({ ...liquidity, ...patch }));
    await assert.rejects(api().liquidity(account18), /SALESFORCE_UNAVAILABLE/);
  }
  salesforce(t, () => asJson({ code: 'PORTFOLIO_NO_DATA' }, 404));
  await assert.rejects(api().liquidity(account18), /PORTFOLIO_NO_DATA/);
});

const maturities = {
  accountId: account18,
  fechaCorte: '2026-01-15',
  resumenMensual: [
    { anio: 2025, mes: 12, capital: '100.00', interes: '5.00' },
    { anio: 2026, mes: 1, capital: '0.00', interes: '2.00' },
    { anio: 2026, mes: 2, capital: '50.00', interes: '3.00' },
  ],
  corteYAnterior: [
    { emisor: null, fechaPago: '2025-12-01', capital: '100.00', interes: '5.00' },
    { emisor: 'Emisor Alfa', fechaPago: '2026-01-31', capital: '0.00', interes: '2.00' },
  ],
  proximoMes: [
    { emisor: 'Emisor Delta', fechaPago: '2026-02-28', capital: '50.00', interes: '3.00' },
  ],
  totalCapitalCorteYAnterior: '100.00',
  totalInteresCorteYAnterior: '7.00',
  totalCapitalProximoMes: '50.00',
  totalInteresProximoMes: '3.00',
};
test('vencimientos: tres meses con cambio de año, tablas y totales sin recalcular', async (t) => {
  const calls = salesforce(t, () => asJson(maturities));
  const result = await api().maturities(account15);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url.pathname, '/services/apexrest/mercapital/v1/portafolio/vencimientos');
  assert.deepEqual(
    result.monthlySummary.map((r) => [r.year, r.month]),
    [
      [2025, 12],
      [2026, 1],
      [2026, 2],
    ],
  );
  assert.equal(result.currentAndPrevious[0].issuer, null);
  assert.equal(result.currentAndPrevious[1].capital.amount, '0.00');
  assert.deepEqual(result.totalCapitalNextMonth, { amount: '50.00', currency: 'USD' });
});
test('vencimientos: vacío, decimales largos y fallos de origen', async (t) => {
  salesforce(t, () =>
    asJson({
      ...maturities,
      corteYAnterior: [],
      proximoMes: [],
      totalCapitalProximoMes: '9007199254740993.7500',
    }),
  );
  const result = await api().maturities(account18);
  assert.deepEqual(result.nextMonth, []);
  assert.equal(result.totalCapitalNextMonth.amount, '9007199254740993.7500');
  for (const patch of [
    { accountId: '001000000000000AAA' },
    { fechaCorte: '2026-02-30' },
    { resumenMensual: [] },
    { resumenMensual: [null, ...maturities.resumenMensual.slice(1)] },
    { resumenMensual: maturities.resumenMensual.map((r) => ({ ...r, mes: 13 })) },
    { resumenMensual: maturities.resumenMensual.map((r) => ({ ...r, anio: 2024 })) },
    { corteYAnterior: null },
    { proximoMes: [null] },
    { proximoMes: [{ ...maturities.proximoMes[0], fechaPago: '2026-02-30' }] },
    { totalCapitalProximoMes: null },
    { totalInteresCorteYAnterior: 'invalid' },
  ]) {
    salesforce(t, () => asJson({ ...maturities, ...patch }));
    await assert.rejects(api().maturities(account18), /SALESFORCE_UNAVAILABLE/);
  }
  salesforce(t, () => asJson({ code: 'PORTFOLIO_NO_DATA' }, 404));
  await assert.rejects(api().maturities(account18), /PORTFOLIO_NO_DATA/);
});

test('catálogo de activación: correo oficial y tipo de cuenta validados, sin fallback real', async (t) => {
  const { SalesforceActivationSource } = require('../dist/activation/catalog');
  const rows = [
    {Id:'001000000000001AAA',Name:'Persona',IsPersonAccount:true,RecordType:{DeveloperName:'PersonAccount'},PersonEmail:' A@EXAMPLE.TEST ',mc_email__c:null,Owner:{Name:'Asesor'}},
    {Id:'001000000000002AAA',Name:'Compañía',IsPersonAccount:false,RecordType:{DeveloperName:'Business'},PersonEmail:null,mc_email__c:'b@example.test',Owner:null},
    {Id:'001000000000003AAA',Name:'Otro',IsPersonAccount:false,RecordType:{DeveloperName:'IndustriesBusiness'},PersonEmail:null,mc_email__c:'c@example.test',Owner:null},
  ];
  const calls = salesforce(t, () => asJson({records:rows,done:true}));
  const source = new SalesforceActivationSource(new SalesforceTransport(config));
  const page = await source.search("Persona");
  assert.equal(page.accounts[0].email,'a@example.test');
  assert.equal(page.accounts[0].ownerName,'Asesor');
  assert.equal(page.accounts[0].type,'natural');
  assert.equal(page.accounts[1].type,'juridica');
  assert.equal(page.accounts[2].type,'unsupported');
  assert.equal(page.accounts[2].email,null);
  assert.ok(String(calls[0].url).includes('/services/data/v66.0/query'));
  assert.match(new URL(calls[0].url).searchParams.get('q'),/WITH USER_MODE ORDER BY Id LIMIT 51/);
  await assert.rejects(source.resolve(['001000000000001AAA']),/SALESFORCE_UNAVAILABLE/);
});

test('catálogo de cuentas busca palabras del nombre sin exigir que sean consecutivas', async (t) => {
  const { SalesforceActivationSource, MockActivationSource } = require('../dist/activation/catalog');
  const record={Id:'001000000000001AAA',Name:'Ana María Cliente',IsPersonAccount:true,RecordType:{DeveloperName:'PersonAccount'},PersonEmail:'ana@example.test',mc_email__c:null,Owner:{Name:'Asesor'}};
  const calls=salesforce(t,()=>asJson({records:[record],done:true}));
  const source=new SalesforceActivationSource(new SalesforceTransport(config));
  const page=await source.search('  Ana    Cliente  ');
  const query=new URL(calls[0].url).searchParams.get('q');
  assert.equal(page.accounts[0].name,record.Name);
  assert.ok(query.includes("(Name LIKE '%Ana%' AND Name LIKE '%Cliente%')"));
  assert.ok(query.includes("PersonEmail LIKE '%Ana    Cliente%'"));
  const mock=new MockActivationSource();
  const result=await mock.search('Pacífico Inversiones');
  assert.equal(result.accounts[0].name,'Inversiones del Pacífico');
  assert.equal((await mock.search('Inversiones inexistente')).accounts.length,0);
  assert.equal((await mock.search('empresa@example.test')).accounts.length,1);
});

test('directorio Salesforce: propietarios de cuentas, búsqueda y correo único', async (t) => {
  const { SalesforceAdvisorDirectory } = require('../dist/advisors/directory');
  const record={Id:'005000000000001AAA',Name:'Asesor',Email:'asesor@example.test',Phone:null,MobilePhone:'+593999000001',IsActive:true};
  const calls=salesforce(t,()=>asJson({records:[record],done:true}));
  const directory=new SalesforceAdvisorDirectory(new SalesforceTransport(config));
  const page=await directory.search("Asesor");
  assert.equal(page.advisors[0].email,'asesor@example.test');
  assert.match(new URL(calls[0].url).searchParams.get('q'),/Id IN \(SELECT OwnerId FROM Account\)/);
  assert.equal((await directory.resolve(record.Id)).name,'Asesor');
});

test('transporte Salesforce conserva el origen asociado al token durante la rotación', async (t) => {
  let settings = {origin:'https://first.my.salesforce.com',id:'first',secret:'fixture'};
  const connection={credentials:async()=>settings};
  const calls=[];
  t.mock.method(global,'fetch',async (url,options)=>{
    calls.push({url:String(url),options});
    return asJson(options.method==='POST'?{access_token:'fixture-token'}:{accountId:'fixture'});
  });
  const transport=new SalesforceTransport(config,connection);
  const authorization=await transport.authorize();
  settings={origin:'https://second.my.salesforce.com',id:'second',secret:'second-fixture'};
  await transport.apexGet(authorization,'/mercapital/v1/portafolio/resumen',{});
  await transport.authorize();
  assert.ok(calls[0].url.startsWith('https://first.my.salesforce.com/'));
  assert.ok(calls[1].url.startsWith('https://first.my.salesforce.com/'));
  assert.equal(calls[1].options.headers.Authorization,'Bearer fixture-token');
  assert.ok(calls[2].url.startsWith('https://second.my.salesforce.com/'));
});

test('Resend envía correo por REST con Bearer y controla el rechazo', async (t) => {
  const { ResendApi } = require('../dist/mail/resend-api');
  const calls=[];
  t.mock.method(global,'fetch',async (url,init)=>{
    calls.push({url,headers:init.headers,body:JSON.parse(init.body)});
    return calls.length===1?asJson({id:'fixture-message'}):asJson({message:'rejected'},403);
  });
  const api=new ResendApi();
  const settings={from:'onboarding@resend.dev',token:'re_fixture'};
  await api.send(settings,'recipient@example.test','Prueba','Contenido');
  assert.equal(calls[0].url,'https://api.resend.com/emails');
  assert.equal(calls[0].headers.Authorization,'Bearer re_fixture');
  assert.deepEqual(calls[0].body,{from:settings.from,to:['recipient@example.test'],subject:'Prueba',text:'Contenido'});
  await assert.rejects(api.send(settings,'recipient@example.test','Prueba','Contenido'),/MAIL_UNAVAILABLE/);
});

test('Google Workspace utiliza SMTP autenticado con STARTTLS, verifica y controla rechazos', async (t) => {
  const nodemailer=require('nodemailer');
  const { GoogleWorkspaceApi }=require('../dist/mail/google-workspace-api');
  const options=[],messages=[];
  let rejected=false;
  let closed=0;
  t.mock.method(nodemailer,'createTransport',config=>{
    options.push(config);
    return {
      verify:async()=>true,
      sendMail:async message=>{
        messages.push(message);
        return rejected?{accepted:[],rejected:[message.to]}:{accepted:[message.to],rejected:[]};
      },
      close:()=>{closed++;},
    };
  });
  const api=new GoogleWorkspaceApi();
  const settings={from:'notifications@example.test',token:'abcdefghijklmnop'};
  await api.verify(settings);
  await api.send(settings,'recipient@example.test','Prueba','Contenido');
  assert.equal(options[0].host,'smtp.gmail.com');
  assert.equal(options[0].port,587);
  assert.equal(options[0].requireTLS,true);
  assert.equal(options[0].secure,false);
  assert.deepEqual(options[0].auth,{user:settings.from,pass:settings.token});
  assert.equal(options[0].tls.minVersion,'TLSv1.2');
  assert.deepEqual(messages[0],{from:settings.from,to:'recipient@example.test',subject:'Prueba',text:'Contenido'});
  rejected=true;
  await assert.rejects(api.send(settings,'recipient@example.test','Prueba','Contenido'),/MAIL_UNAVAILABLE/);
  assert.equal(closed,3);
});
