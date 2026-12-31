const { before, beforeEach, after, test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { Pool } = require('pg');
const { buildApp } = require('../dist/app');
const { Database } = require('../dist/database');
const { Passwords } = require('../dist/auth/passwords');
const { Mail } = require('../dist/mail/mail');
const { PortfolioSource } = require('../dist/portfolio/portfolio');
const { Submissions } = require('../dist/requests/submissions');
const { Sessions } = require('../dist/sessions/sessions');
const { unavailable } = require('../dist/salesforce/transport');

const schema = 'portal_test_' + randomBytes(12).toString('hex');
const origin = 'https://portal.example.test';
const password = 'Clave ficticia de prueba 72';
const logs = [],
  mailbox = [];
let app,
  admin,
  db,
  base,
  seq = 0;
const originalLog = console.log;

before(async () => {
  const target = process.env.TEST_DATABASE_URL;
  if (!target) throw new Error('Configura TEST_DATABASE_URL para una BD local de pruebas.');
  const url = new URL(target);
  if (!['localhost', '127.0.0.1'].includes(url.hostname))
    throw new Error('Las pruebas requieren PostgreSQL local.');
  admin = new Pool({ connectionString: target });
  await admin.query('CREATE SCHEMA ' + schema);
  url.searchParams.set('options', '-c search_path=' + schema);
  Object.assign(process.env, {
    DATABASE_URL: url.href,
    NODE_ENV: 'test',
    OTP_SECRET: randomBytes(32).toString('hex'),
    SF_CONFIG_ENCRYPTION_KEY: randomBytes(32).toString('hex'),
    MAIL_CONFIG_ENCRYPTION_KEY: randomBytes(32).toString('hex'),
    WEB_ORIGINS: origin,
    MAIL_PROVIDER: 'mock',
    SALESFORCE_PROVIDER: 'mock',
    SALESFORCE_ADMIN_PROVIDER: 'mock',
  });
  execFileSync(
    process.execPath,
    ['node_modules/node-pg-migrate/bin/node-pg-migrate.js', 'up', '--schema', schema],
    { stdio: 'pipe' },
  );
  console.log = (...values) => logs.push(values.join(' '));
  app = await buildApp();
  app.get(Mail).send = async (to, kind, value) => {
    mailbox.push({ to, kind, value });
  };
  await app.listen(0, '127.0.0.1');
  db = app.get(Database);
  base = (await app.getUrl()) + '/api/v1';
});
beforeEach(async () => {
  await db.pool.query('DELETE FROM rate_limits');
});
after(async () => {
  console.log = originalLog;
  await app?.close();
  if (admin) {
    try {
      await admin.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE');
    } finally {
      await admin.end();
    }
  }
});
async function post(path, body, headers = {}) {
  return fetch(base + '/auth/' + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}
const bearer = (value) => ({ Authorization: 'Bearer ' + value });
function get(raw, account = 'DEMO-A', query = '') {
  return fetch(base + '/accounts/' + account + '/portfolio/summary' + query, {
    headers: bearer(raw),
  });
}
function letter(email, kind) {
  return mailbox.findLast((m) => m.to === email && m.kind === kind)?.value;
}
async function setup(account = 'DEMO-A') {
  const email = 'fixture' + ++seq + '@example.test';
  await app.get(Passwords).invite(email, account);
  const invitation = letter(email, 'invite');
  const result = await post('invitation/accept', { token: invitation, password });
  assert.equal(result.status, 204);
  return email;
}
async function login(email, client = 'android', pw = password) {
  const response = await post(
    'login',
    { email, password: pw, client },
    client === 'web' ? { origin } : {},
  );
  assert.equal(response.status, 200);
  return (await response.json()).challenge;
}
async function session(email, pw = password) {
  const challenge = await login(email, 'android', pw);
  const result = await post('otp/verify', { challenge, code: letter(email, 'otp') });
  assert.equal(result.status, 200);
  return result.json();
}
test('invitación de un solo uso, desafío sin acceso y consumo OTP concurrente', async () => {
  const email = await setup();
  assert.equal(
    (await post('invitation/accept', { token: letter(email, 'invite'), password })).status,
    401,
  );
  const challenge = await login(email);
  assert.equal((await get(challenge)).status, 401);
  const data = { challenge, code: letter(email, 'otp') };
  const responses = await Promise.all([post('otp/verify', data), post('otp/verify', data)]);
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 401]);
  assert.equal((await post('otp/verify', data)).status, 401);
});
test('OTP incorrecto, vencido y sustituido por reenvío', async () => {
  const email = await setup();
  const challenge = await login(email);
  const old = letter(email, 'otp');
  const bad = old === '000000' ? '000001' : '000000';
  assert.equal((await post('otp/verify', { challenge, code: bad })).status, 401);
  const resend = await post('otp/resend', { challenge });
  assert.equal(resend.status, 200);
  const fresh = (await resend.json()).challenge;
  assert.equal((await post('otp/verify', { challenge, code: old })).status, 401);
  await db.pool.query(
    "UPDATE otp_challenges SET expires_at=now()-interval '1 second' WHERE user_id=(SELECT id FROM users WHERE email=$1)",
    [email],
  );
  assert.equal(
    (await post('otp/verify', { challenge: fresh, code: letter(email, 'otp') })).status,
    401,
  );
});
test('límite de intentos propio del desafío', async () => {
  const email = await setup();
  const challenge = await login(email);
  const code = letter(email, 'otp');
  for (let i = 0; i < 5; i++) {
    assert.equal(
      (await post('otp/verify', { challenge, code: code === '000000' ? '000001' : '000000' }))
        .status,
      401,
    );
  }
  assert.equal((await post('otp/verify', { challenge, code })).status, 401);
});
test('portafolio acotado, aislamiento entre cuentas y errores del proveedor', async () => {
  const a = await session(await setup());
  const b = await session(await setup('DEMO-B'));
  const linked = await fetch(base + '/accounts', { headers: bearer(b.accessToken) });
  assert.deepEqual(await linked.json(), { accounts: ['DEMO-B'], nextAfter: null });
  const denied = await get(b.accessToken);
  assert.equal(denied.status, 403);
  assert.equal((await denied.json()).code, 'ACCOUNT_FORBIDDEN');
  assert.equal((await get(b.accessToken, 'DEMO-B')).status, 404);
  const response = await get(a.accessToken);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const summary = await response.json();
  assert.equal(summary.accountId, 'DEMO-A');
  assert.equal(summary.cutDate, '2026-06-15');
  assert.deepEqual(summary.totalAmount, { amount: '313.00', currency: 'USD' });
  assert.equal(summary.weightedYieldPercent, '6.80');
  assert.equal(summary.bySector.length, 1);
  assert.equal((await get(a.accessToken, 'DEMO-A/extra')).status, 404);
  const fixed = await (
    await fetch(base + '/accounts/DEMO-A/portfolio/fixed-income', {
      headers: bearer(a.accessToken),
    })
  ).json();
  assert.equal(fixed.investments.length, 3);
  assert.deepEqual(fixed.totalNominalValue, { amount: '150.00', currency: 'USD' });
  const foreign = await fetch(base + '/accounts/DEMO-B/portfolio/fixed-income', {
    headers: bearer(a.accessToken),
  });
  assert.equal((await foreign.json()).code, 'ACCOUNT_FORBIDDEN');
  const source = app.get(PortfolioSource);
  const read = source.summary;
  source.summary = async () => {
    throw unavailable();
  };
  try {
    const failure = await get(a.accessToken);
    assert.equal(failure.status, 503);
    assert.deepEqual(Object.keys(await failure.json()).sort(), ['code', 'requestId']);
  } finally {
    source.summary = read;
  }
});
test('rotación y reutilización revocan solo la familia afectada', async () => {
  const email = await setup();
  const original = await session(email);
  const other = await session(email);
  const renewed = await post('refresh', { refreshToken: original.refreshToken });
  assert.equal(renewed.status, 200);
  const tokens = await renewed.json();
  assert.notEqual(tokens.refreshToken, original.refreshToken);
  assert.equal((await get(original.accessToken)).status, 401);
  assert.equal((await post('refresh', { refreshToken: original.refreshToken })).status, 401);
  assert.equal((await get(tokens.accessToken)).status, 401);
  assert.equal((await post('refresh', { refreshToken: tokens.refreshToken })).status, 401);
  assert.equal((await get(other.accessToken)).status, 200);
});
test('recuperación uniforme, cambio y desactivación revocan credenciales', async () => {
  const email = await setup();
  const old = await session(email);
  const ask = await post('password/recover', { email });
  const unknown = await post('password/recover', { email: 'unknown@example.test' });
  assert.equal(ask.status, 202);
  assert.deepEqual(await ask.json(), await unknown.json());
  await app.get(Passwords).deliverRecovery();
  const token = letter(email, 'recover');
  const next = password + '!';
  assert.equal((await post('password/reset', { token, password: next })).status, 204);
  assert.equal((await post('password/reset', { token, password: next })).status, 401);
  assert.equal((await get(old.accessToken)).status, 401);
  assert.equal((await post('refresh', { refreshToken: old.refreshToken })).status, 401);
  const current = await session(email, next);
  assert.equal(
    (
      await post(
        'password/change',
        { currentPassword: next, password },
        bearer(current.accessToken),
      )
    ).status,
    204,
  );
  assert.equal((await get(current.accessToken)).status, 401);
  const last = await session(email);
  await db.pool.query('UPDATE users SET active=false WHERE email=$1', [email]);
  await db.pool.query('UPDATE users SET active=true WHERE email=$1', [email]);
  assert.equal((await get(last.accessToken)).status, 401);
});
test('web entrega cookies privadas, exige Origin y separa transporte Android', async () => {
  const email = await setup();
  const challenge = await login(email, 'web');
  const res = await post('otp/verify', { challenge, code: letter(email, 'otp') }, { origin });
  assert.deepEqual(await res.json(), { expiresIn: 600 });
  const cookies = res.headers.getSetCookie();
  assert.equal(cookies.length, 2);
  for (const c of cookies)
    for (const flag of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/'])
      assert.ok(c.includes(flag));
  const cookie = cookies.map((c) => c.split(';')[0]).join('; ');
  assert.equal((await post('refresh', {}, { cookie })).status, 403);
  assert.equal(
    (await post('refresh', {}, { cookie, origin: 'https://other.example.test' })).status,
    403,
  );
  const raw = cookies
    .find((c) => c.startsWith('__Host-mc_refresh'))
    .split(';')[0]
    .split('=')[1];
  assert.equal((await post('refresh', { refreshToken: raw })).status, 401);
  assert.equal((await post('refresh', {}, { cookie, origin })).status, 200);
});
test('cierre individual y global; vinculación desactivada deniega de inmediato', async () => {
  const email = await setup();
  const a = await session(email),
    b = await session(email);
  assert.equal((await post('logout', {}, bearer(a.accessToken))).status, 204);
  assert.equal((await get(a.accessToken)).status, 401);
  assert.equal((await get(b.accessToken)).status, 200);
  await db.pool.query(
    'UPDATE account_links SET active=false WHERE user_id=(SELECT id FROM users WHERE email=$1)',
    [email],
  );
  assert.equal((await get(b.accessToken)).status, 403);
  const c = await session(email);
  assert.equal((await post('logout-all', {}, bearer(c.accessToken))).status, 204);
  assert.equal((await get(b.accessToken)).status, 401);
  assert.equal((await get(c.accessToken)).status, 401);
});
test('idempotencia bajo concurrencia y tras una escritura ambigua', async () => {
  const tokens = await session(await setup());
  const identity = await app.get(Sessions).authenticate(tokens.accessToken, 'android');
  const submissions = app.get(Submissions);
  const key = randomUUID();
  const body = { subject: 'Consulta ficticia', message: 'Prueba' };
  let sent = 0;
  const submit = async () => {
    sent++;
    return 'demo-request';
  };
  const send = (k = key, payload = body, write = submit) =>
    submissions.create(identity, 'DEMO-A', k, payload, write);
  await Promise.allSettled([send(), send()]);
  assert.equal(await send(), 'demo-request');
  assert.equal(sent, 1);
  await assert.rejects(send(key, { ...body, message: 'Otro' }), /IDEMPOTENCY_CONFLICT/);
  const ambiguous = randomUUID();
  await assert.rejects(
    send(ambiguous, body, async () => {
      throw Error();
    }),
    /SUBMISSION_UNCONFIRMED/,
  );
  await assert.rejects(send(ambiguous), /SUBMISSION_PENDING/);
  assert.equal(sent, 1);
});
test('DTOs estrictos, rate limit persistente y logs sin credenciales', async () => {
  assert.equal(
    (
      await post(
        'login',
        { email: 'a@example.test', password, client: 'web', active: true },
        { origin },
      )
    ).status,
    400,
  );
  for (let i = 0; i < 6; i++)
    assert.equal((await post('password/recover', { email: 'limited@example.test' })).status, 202);
  assert.equal((await post('password/recover', { email: 'limited@example.test' })).status, 429);
  const record = await db.pool.query(
    'SELECT count(*) AS n FROM rate_limits WHERE blocked_until>now()',
  );
  assert.ok(Number(record.rows[0].n) > 0);
  const out = logs.join('\n');
  assert.ok(out.includes('requestId'));
  for (const line of logs)
    assert.deepEqual(Object.keys(JSON.parse(line)).sort(), [
      'durationMs',
      'event',
      'requestId',
      'status',
    ]);
  for (const secret of [password, ...mailbox.map((m) => m.value)])
    assert.ok(!out.includes(JSON.stringify(secret)));
});

test('contrato local, salud y límite de cuerpo con error privado', async () => {
  const ready = await fetch(base + '/health');
  assert.deepEqual(await ready.json(), { status: 'ok' });
  const contract = await (await fetch(base + '/openapi.json')).json();
  assert.ok(contract.paths['/accounts/{accountId}/portfolio/summary'].get.security.length);
  const oversized = await post('login', { password: 'a'.repeat(17000) });
  assert.equal(oversized.status, 413);
  assert.equal((await oversized.json()).code, 'PAYLOAD_TOO_LARGE');
});
test('un rechazo de correo en el login impide emitir el desafío', async () => {
  const email = await setup();
  const mail = app.get(Mail);
  const send = mail.send;
  mail.send = async () => {
    throw new (require('@nestjs/common').ServiceUnavailableException)('MAIL_UNAVAILABLE');
  };
  try {
    const denied = await post('login', { email, password, client: 'android' });
    assert.equal(denied.status, 503);
    assert.equal((await denied.json()).code, 'MAIL_UNAVAILABLE');
    const rows = await db.pool.query(
      'SELECT digest FROM otp_challenges WHERE user_id=(SELECT id FROM users WHERE email=$1)',
      [email],
    );
    assert.equal(rows.rowCount, 0);
  } finally {
    mail.send = send;
  }
});
test('el login actualiza parámetros antiguos de Argon2id', async () => {
  const argon = require('argon2');
  const email = await setup();
  await db.pool.query('UPDATE users SET password_hash=$1 WHERE email=$2', [
    await argon.hash(password, {
      type: argon.argon2id,
      memoryCost: 8192,
      timeCost: 2,
      parallelism: 1,
    }),
    email,
  ]);
  await login(email);
  const updated = await db.pool.query('SELECT password_hash FROM users WHERE email=$1', [email]);
  assert.equal(
    argon.needsRehash(
      updated.rows[0].password_hash,
      require('../dist/auth/credentials').passwordOptions,
    ),
    false,
  );
});

test('renta variable: ruta protegida con ambas secciones y autorización de cuenta', async () => {
  const tokens = await session(await setup());
  const request = (account) =>
    fetch(base + '/accounts/' + account + '/portfolio/equity', {
      headers: bearer(tokens.accessToken),
    });
  const response = await request('DEMO-A');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const body = await response.json();
  assert.equal(body.summary.totalEffectiveValue.amount, '200.00');
  assert.equal(body.detail.investments[0].quantity, '10.00');
  assert.equal((await request('DEMO-B')).status, 403);
  assert.equal((await fetch(base + '/accounts/DEMO-A/portfolio/equity')).status, 401);
});

test('liquidez: sesión y cuenta autorizada, datos privados y cierre igual al resumen sintético', async () => {
  const tokens = await session(await setup());
  const url = (account) => base + '/accounts/' + account + '/portfolio/liquidity';
  assert.equal((await fetch(url('DEMO-A'))).status, 401);
  const headers = bearer(tokens.accessToken);
  assert.equal((await fetch(url('DEMO-B'), { headers })).status, 403);
  const response = await fetch(url('DEMO-A'), { headers });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const detail = await response.json();
  const summary = await (await get(tokens.accessToken)).json();
  assert.deepEqual(detail.totalAvailableLiquidity, summary.availableLiquidity);
  assert.equal(detail.movements[0].description, 'Movimiento sintético');
});

test('vencimientos: autorización por cuenta y tres períodos para las tablas y gráfico', async () => {
  const tokens = await session(await setup());
  const url = (account) => base + '/accounts/' + account + '/portfolio/maturities';
  assert.equal((await fetch(url('DEMO-A'))).status, 401);
  const headers = bearer(tokens.accessToken);
  assert.equal((await fetch(url('DEMO-B'), { headers })).status, 403);
  const response = await fetch(url('DEMO-A'), { headers });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const result = await response.json();
  assert.equal(result.monthlySummary.length, 3);
  assert.equal(result.currentAndPrevious.length, 2);
  assert.equal(result.nextMonth.length, 1);
});

test('estados: listado y PDF requieren sesión y vínculo de cuenta',async()=>{
 const tokens=await session(await setup()),headers=bearer(tokens.accessToken);
 const baseUrl=account=>base+'/accounts/'+account+'/statements';
 assert.equal((await fetch(baseUrl('DEMO-A'))).status,401);
 assert.equal((await fetch(baseUrl('DEMO-B'),{headers})).status,403);
 const list=await fetch(baseUrl('DEMO-A'),{headers});
 assert.equal(list.status,200);assert.equal(list.headers.get('cache-control'),'no-store');
 const data=await list.json();
 const id=data.cuts[0].files[0].documentId;
 const pdf=await fetch(baseUrl('DEMO-A')+'/'+id+'/pdf',{headers});
 assert.equal(pdf.status,200);
 assert.equal(pdf.headers.get('content-type'),'application/pdf');
 assert.ok(pdf.headers.get('content-disposition').startsWith('attachment;'));
 assert.ok((await pdf.text()).startsWith('%PDF-'));
 assert.equal((await fetch(baseUrl('DEMO-B')+'/'+id+'/pdf',{headers})).status,403);
 assert.equal((await fetch(baseUrl('DEMO-A')+'/069000000000002AAA/pdf',{headers})).status,404);
 assert.equal((await fetch(baseUrl('DEMO-A')+'/invalid/pdf',{headers})).status,400);
});

test('compras-ventas: filtros, paginación, detalle y aislamiento por cuenta', async () => {
  const tokens = await session(await setup()),
    headers = bearer(tokens.accessToken);
  const root = (account) => base + '/accounts/' + account + '/transactions';
  assert.equal((await fetch(root('DEMO-A'))).status, 401);
  assert.equal((await fetch(root('DEMO-B'), { headers })).status, 403);
  const response = await fetch(root('DEMO-A') + '?type=Compra&pageSize=1', { headers });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const list = await response.json();
  assert.equal(list.orders.length, 1);
  assert.equal(list.totalFilteredOrders, 1);
  const id = list.orders[0].orderId;
  assert.equal((await fetch(root('DEMO-A') + '/' + id, { headers })).status, 200);
  assert.equal((await fetch(root('DEMO-B') + '/' + id, { headers })).status, 403);
  for (const query of [
    '?from=2026-02-30',
    '?from=2026-06-15&to=2026-06-01',
    '?pageSize=51',
    '?type=Transferencia',
    '?unexpected=true',
  ]) {
    assert.equal((await fetch(root('DEMO-A') + query, { headers })).status, 400);
  }
  assert.equal((await fetch(root('DEMO-A') + '/invalid', { headers })).status, 400);
});

test('servicio: creación idempotente, DTO estricto y aislamiento entre solicitantes', async () => {
  const a = await session(await setup());
  const b = await session(await setup());
  const root = '/accounts/DEMO-A/requests';
  const read = (path, token = a.accessToken) =>
    fetch(base + root + path, { headers: bearer(token) });
  const create = (body, key = randomUUID(), token = a.accessToken, account = 'DEMO-A') =>
    fetch(base + '/accounts/' + account + '/requests', {
      method: 'POST',
      headers: {
        ...bearer(token),
        'content-type': 'application/json',
        'idempotency-key': key,
      },
      body: JSON.stringify(body),
    });
  const body = {
    requestType: 'Otras solicitudes',
    detail: 'Solicitud sintética',
    orderIds: [],
  };
  const options = await read('/options');
  assert.equal(options.status, 200);
  const choices = await options.json();
  assert.equal(choices.requestTypes.length, 6);
  assert.equal(choices.requestTypes[5].showInvestments, false);
  const key = randomUUID();
  const first = await create(body, key);
  assert.equal(first.status, 201);
  const { requestId } = await first.json();
  assert.deepEqual(await (await create(body, key)).json(), {
    requestId,
    caseNumber: '00000001',
    subject: 'Otras solicitudes',
    status: 'En revisión',
  });
  assert.equal((await create({ ...body, detail: 'Cambió' }, key)).status, 409);
  assert.equal((await create({ ...body, userId: randomUUID() })).status, 400);
  assert.equal((await create(body, 'invalid')).status, 400);
  assert.equal((await create(body, randomUUID(), a.accessToken, 'DEMO-B')).status, 403);
  assert.equal(first.headers.get('cache-control'),'no-store');
  assert.deepEqual(await (await read('')).json(), {
    accountId: 'DEMO-A',
    requests: [
      {
        requestId,
        caseNumber: '00000001',
        subject: 'Otras solicitudes',
        status: 'En revisión',
        description: 'Solicitud sintética',
      },
    ],
    nextAfter: null,
  });
  assert.deepEqual(await (await read('', b.accessToken)).json(), { accountId: 'DEMO-A', requests: [], nextAfter: null });
  assert.equal((await fetch(base + '/accounts/DEMO-B/requests', { headers: bearer(a.accessToken) })).status, 403);
  assert.equal((await read('?after=invalid')).status, 400);
  assert.equal((await read('/'+requestId)).status,404);
  // La misma clave pertenece a otro solicitante; no reutiliza el caso ajeno.
  const other=await create(body,key,b.accessToken);
  assert.equal(other.status,201);
  const otherId = (await other.json()).requestId;
  assert.notEqual(otherId, requestId);
  assert.deepEqual((await (await read('', b.accessToken)).json()).requests, [
    {
      requestId: otherId,
      caseNumber: '00000002',
      subject: 'Otras solicitudes',
      status: 'En revisión',
      description: 'Solicitud sintética',
    },
  ]);
  assert.equal((await create({ ...body, orderIds: ['a02000000000001AAA'] })).status, 400);
  const selected = {
    ...body,
    requestType: 'Solicitar documentos de una inversión',
    orderIds: ['a02000000000002AAA'],
  };
  const fixedKey = randomUUID();
  assert.equal((await create(selected, fixedKey)).status, 400);
  assert.equal(
    (await create({ ...selected, orderIds: ['a02000000000001AAA'] }, fixedKey)).status,
    201,
  );

});

test('servicio: conciliación de escritura ambigua no repite la creación', async () => {
  const tokens = await session(await setup());
  const identity = await app.get(Sessions).authenticate(tokens.accessToken, 'android');
  const submissions = app.get(Submissions);
  const key = randomUUID(),
    body = { subject: 'Otras solicitudes', message: 'Sintético', orderIds: [] };
  let writes = 0;
  const write = async () => {
    writes++;
    throw Error('respuesta perdida');
  };
  await assert.rejects(
    submissions.create(identity, 'DEMO-A', key, body, write),
    /SUBMISSION_UNCONFIRMED/,
  );
  assert.equal(
    await submissions.create(
      identity,
      'DEMO-A',
      key,
      body,
      write,
      async () => '500000000000001AAA',
    ),
    '500000000000001AAA',
  );
  assert.equal(
    await submissions.create(identity, 'DEMO-A', key, body, write),
    '500000000000001AAA',
  );
  assert.equal(writes, 1);
});

test('servicio: fallo antes de intentar la escritura libera la reserva', async () => {
  const tokens=await session(await setup());
  const identity=await app.get(Sessions).authenticate(tokens.accessToken,'android');
  const submissions=app.get(Submissions);
  const key=randomUUID(),body={subject:'Otras solicitudes',message:'Sintético',orderIds:[]};
  let writes=0;
  const write=async()=>{writes++;return '500000000000001AAA';};
  await assert.rejects(submissions.create(identity,'DEMO-A',key,body,write,undefined,async()=>{throw unavailable();}),/SALESFORCE_UNAVAILABLE/);
  assert.equal(writes,0);
  assert.equal(await submissions.create(identity,'DEMO-A',key,body,write),'500000000000001AAA');
  assert.equal(writes,1);
});

test('asesor: catálogo local, foto autorizada y match vigente por correo del Owner',async(t)=>{
 const {Advisors}=require('../dist/advisors/advisors');
 const {AdvisorOwnerSource}=require('../dist/advisors/advisor');
 const advisors=app.get(Advisors),owner=app.get(AdvisorOwnerSource);
 const tokens=await session(await setup()),headers=bearer(tokens.accessToken);
 const root=(account='DEMO-A')=>base+'/accounts/'+account+'/advisor';
 const get=(path='',h=headers)=>fetch(root()+path,{headers:h});
 assert.equal((await get('',{})).status,401);
 assert.equal((await fetch(root('DEMO-B'),{headers})).status,403);
 assert.deepEqual(await (await get()).json(),{accountId:'DEMO-A',advisor:null});
 await advisors.save({email:' ASESOR@example.test ',name:'Asesor Local Sintético',phone:null,mobile:'+593 999 000 001',active:true});
 const r=await get();assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');
 const data=(await r.json()).advisor;
 assert.equal(data.name,'Asesor Local Sintético');assert.equal(data.email,'asesor@example.test');
 assert.equal(data.whatsappUrl,'https://wa.me/593999000001');assert.equal(data.phone,null);assert.equal(data.photoUrl,null);
 assert.equal((await get('/photo')).status,404);
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2ioAAAAASUVORK5CYII=','base64');
 await advisors.setPhoto('asesor@example.test',png);
 const withPhoto=(await (await get()).json()).advisor;
 assert.equal(withPhoto.photoUrl,'/api/v1/accounts/DEMO-A/advisor/photo');
 const photo=await get('/photo');assert.equal(photo.status,200);assert.equal(photo.headers.get('content-type'),'image/png');
 assert.equal(photo.headers.get('cache-control'),'no-store');assert.equal(photo.headers.get('x-content-type-options'),'nosniff');
 assert.deepEqual(Buffer.from(await photo.arrayBuffer()),png);
 assert.equal((await get('/photo',{})).status,401);
 assert.equal((await fetch(root('DEMO-B')+'/photo',{headers})).status,403);
 // La carga se administra por CLI, nunca desde una sesión de cliente.
 assert.equal((await fetch(root()+'/photo',{method:'POST',headers:{...headers,'content-type':'application/json'},body:'{}'})).status,404);
 await advisors.save({email:'asesor@example.test',name:'Nombre Actualizado',phone:'02 222 2222',mobile:null,active:true});
 assert.equal((await get('/photo')).status,200);
 assert.equal((await (await get()).json()).advisor.whatsappUrl,'https://wa.me/022222222');
 await advisors.save({email:'segundo@example.test',name:'Segundo Asesor Sintético',phone:null,mobile:null,active:true});
 const stub=t.mock.method(owner,'email',async()=> 'segundo@example.test');
 assert.equal((await (await get()).json()).advisor.name,'Segundo Asesor Sintético');
 assert.equal((await get('/photo')).status,404);
 stub.mock.mockImplementation(async()=> 'sin-coincidencia@example.test');
 assert.equal((await (await get()).json()).advisor,null);
 stub.mock.mockImplementation(async()=>{throw unavailable();});
 assert.equal((await get()).status,503);assert.equal((await get('/photo')).status,503);
 stub.mock.restore();
 await advisors.deactivate('asesor@example.test');assert.equal((await (await get()).json()).advisor,null);
 assert.equal((await get('/photo')).status,404);
});

test('asesor: CLI guarda ficha, carga y retira foto sin exponer datos',async()=>{
 const {mkdtemp,writeFile,rm}=require('node:fs/promises');const {join}=require('node:path');const {tmpdir}=require('node:os');
 const {Advisors}=require('../dist/advisors/advisors');const advisors=app.get(Advisors);
 const folder=await mkdtemp(join(tmpdir(),'advisor-cli-'));const config=join(folder,'asesor.json'),image=join(folder,'foto.png');
 const command=(...args)=>execFileSync(process.execPath,['dist/advisors/admin.js',...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
 try{
  await writeFile(config,JSON.stringify({email:' CLI@example.test ',name:'Asesor CLI Sintético',phone:null,mobile:null,active:true}));
  assert.equal(command('save',config).trim(),'Operación de asesor completada.');
  assert.equal((await advisors.find('cli@example.test')).name,'Asesor CLI Sintético');
  await writeFile(image,Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2ioAAAAASUVORK5CYII=','base64'));
  command('photo','cli@example.test',image);assert.equal((await advisors.photo('cli@example.test')).type,'image/png');
  command('remove-photo','cli@example.test');await assert.rejects(advisors.photo('cli@example.test'),/ADVISOR_PHOTO_NOT_FOUND/);
  await writeFile(config,JSON.stringify({email:'cli@example.test',name:'Otro',unknown:true}));assert.throws(()=>command('save',config));
  assert.equal((await advisors.find('cli@example.test')).name,'Asesor CLI Sintético');
  command('deactivate','cli@example.test');assert.equal(await advisors.find('cli@example.test'),undefined);
 }finally{await rm(folder,{recursive:true,force:true});}
});

test('perfiles: Admin y Cliente mantienen OTP, auth/me y separación financiera',async()=>{
 const email='admin-fixture'+(++seq)+'@example.test';
 await app.get(Passwords).inviteAdmin(email);
 const accepted=await post('invitation/accept',{token:letter(email,'invite'),password});
 assert.equal(accepted.status,204);assert.equal(accepted.headers.get('set-cookie'),null);
 const challenge=await login(email);
 assert.equal((await fetch(base+'/auth/me',{headers:bearer(challenge)})).status,401);
 const verify=await post('otp/verify',{challenge,code:letter(email,'otp')});assert.equal(verify.status,200);
 const tokens=await verify.json(),headers=bearer(tokens.accessToken);
 const response=await fetch(base+'/auth/me',{headers});assert.equal(response.status,200);
 const me=await response.json();assert.equal(me.role,'admin');assert.equal(me.email,email);
 assert.deepEqual(Object.keys(me).sort(),['email','role','userId']);
 assert.equal(response.headers.get('cache-control'),'no-store');
 for(const path of ['/accounts','/accounts/DEMO-A/portfolio/summary','/accounts/DEMO-A/portfolio/fixed-income',
  '/accounts/DEMO-A/portfolio/equity','/accounts/DEMO-A/portfolio/liquidity','/accounts/DEMO-A/portfolio/maturities',
  '/accounts/DEMO-A/statements','/accounts/DEMO-A/transactions','/accounts/DEMO-A/requests/options','/accounts/DEMO-A/requests','/accounts/DEMO-A/advisor','/accounts/DEMO-A/advisor/photo']){
  const denied=await fetch(base+path,{headers});assert.equal(denied.status,403,path);assert.equal((await denied.json()).code,'ROLE_FORBIDDEN');
 }
 const deniedPost=await fetch(base+'/accounts/DEMO-A/requests',{method:'POST',headers:{...headers,'content-type':'application/json'},body:'{}'});
 assert.equal(deniedPost.status,403);
 await assert.rejects(app.get(Passwords).invite(email,'DEMO-A'));
 await assert.rejects(db.pool.query("INSERT INTO account_links(user_id,account_id) VALUES($1,'DEMO-A')",[me.userId]),/ACCOUNT_ROLE_FORBIDDEN/);
 const clientEmail=await setup(),client=await session(clientEmail);
 const clientMe=await fetch(base+'/auth/me',{headers:bearer(client.accessToken)});assert.equal((await clientMe.json()).role,'client');
 await assert.rejects(app.get(Passwords).inviteAdmin(clientEmail),/ROLE_CONFLICT/);
 const escalated=await post('login',{email:clientEmail,password,client:'android',role:'admin'});assert.equal(escalated.status,400);
 const logout=await post('logout',{},headers);assert.equal(logout.status,204);
 assert.equal((await fetch(base+'/auth/me',{headers})).status,401);
});

test('perfiles: cambiar rol revoca sesiones, refresh y desafíos pendientes',async()=>{
 const email='admin-role'+(++seq)+'@example.test';await app.get(Passwords).inviteAdmin(email);
 assert.equal((await post('invitation/accept',{token:letter(email,'invite'),password})).status,204);
 const tokens=await session(email);const challenge=await login(email);
 await db.pool.query("UPDATE users SET role='client' WHERE email=$1",[email]);
 assert.equal((await fetch(base+'/auth/me',{headers:bearer(tokens.accessToken)})).status,401);
 assert.equal((await post('refresh',{refreshToken:tokens.refreshToken})).status,401);
 assert.equal((await post('otp/verify',{challenge,code:letter(email,'otp')})).status,401);
 const newTokens=await session(email);
 assert.equal((await (await fetch(base+'/auth/me',{headers:bearer(newTokens.accessToken)})).json()).role,'client');
});

test('bootstrap Admin: convierte una cuenta Cliente local y permite entrar sin OTP solo a esa cuenta',async()=>{
 const email=await setup('DEMO-A');
 await app.get(Passwords).bootstrapAdmin(email);
 const user=(await db.pool.query('SELECT id,role,otp_enabled FROM users WHERE email=$1',[email])).rows[0];
 assert.equal(user.role,'admin');assert.equal(user.otp_enabled,false);
 assert.equal((await db.pool.query('SELECT count(*) AS n FROM account_links WHERE user_id=$1',[user.id])).rows[0].n,'0');
 const before=mailbox.filter(item=>item.to===email&&item.kind==='otp').length;
 const response=await post('login',{email,password,client:'web'},{origin});
 assert.equal(response.status,200);assert.deepEqual(await response.json(),{authenticated:true});
 assert.equal(mailbox.filter(item=>item.to===email&&item.kind==='otp').length,before);
 const cookies=response.headers.getSetCookie().map(item=>item.split(';')[0]).join('; ');
 const identity=await fetch(base+'/auth/me',{headers:{cookie:cookies}});
 assert.equal((await identity.json()).role,'admin');
});

test('cuenta única: invitaciones concurrentes no cambian ni agregan una segunda cuenta',async()=>{
 const email='single'+(++seq)+'@example.test',passwords=app.get(Passwords);
 const before=mailbox.length;
 const results=await Promise.allSettled([passwords.invite(email,'DEMO-A'),passwords.invite(email,'DEMO-B')]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 assert.equal(results.filter(r=>r.status==='rejected')[0].reason.message,'ACCOUNT_ALREADY_LINKED');
 assert.equal(mailbox.length,before+1);
 const user=(await db.pool.query('SELECT id FROM users WHERE email=$1',[email])).rows[0].id;
 const links=await db.pool.query('SELECT account_id FROM account_links WHERE user_id=$1',[user]);assert.equal(links.rows.length,1);
 const chosen=links.rows[0].account_id;
 await passwords.invite(email,chosen);assert.equal(mailbox.length,before+2);
 await db.pool.query('UPDATE account_links SET active=false WHERE user_id=$1',[user]);
 await assert.rejects(passwords.invite(email,chosen),/ACCOUNT_LINK_INACTIVE/);
 await assert.rejects(db.pool.query("INSERT INTO account_links(user_id,account_id) VALUES($1,'DEMO-C')",[user]),e=>e.code==='23505');
 assert.equal((await db.pool.query('SELECT active FROM account_links WHERE user_id=$1',[user])).rows[0].active,false);
});

test('CLI: alta Admin sin cuenta y vínculo Cliente sin reemplazos',async()=>{
 const {mkdtemp,rm}=require('node:fs/promises');
 const {join}=require('node:path');const {tmpdir}=require('node:os');
 const folder=await mkdtemp(join(tmpdir(),'profile-cli-'));
 const entry=join(process.cwd(),'dist/admin.js');
 const command=(...args)=>execFileSync(process.execPath,[entry,...args],{cwd:folder,encoding:'utf8',stdio:['ignore','pipe','pipe']});
 try{
  const adminEmail='admin-cli'+(++seq)+'@example.test';command('invite-admin',adminEmail);
  const found=(await db.pool.query('SELECT id,role,password_hash FROM users WHERE email=$1',[adminEmail])).rows[0];
  assert.equal(found.role,'admin');assert.equal(found.password_hash,null);
  assert.equal((await db.pool.query('SELECT count(*) AS n FROM account_links WHERE user_id=$1',[found.id])).rows[0].n,'0');
  assert.throws(()=>command('link',adminEmail,'DEMO-A'));
  const email=await setup();command('link',email,'DEMO-A');
  assert.throws(()=>command('link',email,'DEMO-B'));
  command('unlink',email,'DEMO-A');assert.throws(()=>command('link',email,'DEMO-B'));command('link',email,'DEMO-A');
  assert.throws(()=>command('invite-admin',email));
  assert.equal((await db.pool.query('SELECT account_id,active FROM account_links WHERE user_id=(SELECT id FROM users WHERE email=$1)',[email])).rows[0].account_id,'DEMO-A');
  const bootstrapEmail=await setup('DEMO-B');
  command('bootstrap-admin',bootstrapEmail);
  let bootstrapped=(await db.pool.query('SELECT id,role,otp_enabled FROM users WHERE email=$1',[bootstrapEmail])).rows[0];
  assert.equal(bootstrapped.role,'admin');assert.equal(bootstrapped.otp_enabled,false);
  assert.equal((await db.pool.query('SELECT count(*) AS n FROM account_links WHERE user_id=$1',[bootstrapped.id])).rows[0].n,'0');
  command('set-admin-otp',bootstrapEmail,'on');
  bootstrapped=(await db.pool.query('SELECT otp_enabled FROM users WHERE email=$1',[bootstrapEmail])).rows[0];
  assert.equal(bootstrapped.otp_enabled,true);
  assert.throws(()=>command('set-admin-otp',email,'off'));
  const real15='001Su00000AbCdE',real18='001Su00000AbCdEIAV';
  const idEmail=await setup(real15);
  command('link',idEmail,real18);command('unlink',idEmail,real15);
  assert.equal((await db.pool.query('SELECT active FROM account_links WHERE user_id=(SELECT id FROM users WHERE email=$1)',[idEmail])).rows[0].active,false);
 }finally{await rm(folder,{recursive:true,force:true});}
});

test('activación administrativa: catálogo, conflictos, lote idempotente y vínculo al aceptar', async () => {
  const { ClientInvitations } = require('../dist/activation/invitations');
  const { ActivationSource } = require('../dist/activation/catalog');
  const administrator = 'activation-admin@example.test';
  await app.get(Passwords).inviteAdmin(administrator);
  assert.equal((await post('invitation/accept',{ token: letter(administrator,'invite'), password })).status,204);
  const adminTokens = await session(administrator);
  const clientTokens = await session(await setup());
  const adminHeaders = bearer(adminTokens.accessToken);
  const call = (route, body, key) => fetch(base + '/admin' + route, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { ...adminHeaders, ...(body === undefined ? {} : {'Content-Type':'application/json'}), ...(key ? {'Idempotency-Key':key} : {}) },
    ...(body === undefined ? {} : {body:JSON.stringify(body)}),
  });
  assert.equal((await fetch(base+'/admin/accounts',{ headers: bearer(clientTokens.accessToken) })).status,403);
  assert.equal((await fetch(base+'/admin/accounts')).status,401);
  const source = app.get(ActivationSource);
  const data = await (await call('/accounts')).json();
  const rows = data.accounts;
  const ana = rows.find(row=>row.email==='ana.cliente@example.test');
  const company = rows.find(row=>row.email==='empresa@example.test');
  const missing = rows.find(row=>row.name==='Cuenta sin correo');
  const shared = rows.filter(row=>row.email==='compartido@example.test');
  assert.equal(missing.eligibility,'missing_email');
  const conflicting = await (await call('/invitations/preview',{accountIds:shared.map(row=>row.accountId)})).json();
  assert.equal(conflicting.eligible,false);
  assert.ok(conflicting.rows.every(row=>row.eligibility==='duplicate_email'));
  assert.equal((await call('/invitations',{accountIds:shared.map(row=>row.accountId),fingerprint:conflicting.fingerprint},randomUUID())).status,409);
  assert.equal((await db.pool.query("SELECT count(*) FROM users WHERE email='compartido@example.test'")).rows[0].count,'0');

  const selection = [ana.accountId,company.accountId];
  const preview = await (await call('/invitations/preview',{accountIds:selection})).json();
  assert.equal(preview.eligible,true);
  const body = {accountIds:selection,fingerprint:preview.fingerprint};
  assert.equal((await call('/invitations',{...body,email:'otro@example.test'},randomUUID())).status,400);
  const key = randomUUID();
  const first = await call('/invitations',body,key);
  assert.equal(first.status,202);
  const batch = await first.json();
  const replay = await (await call('/invitations',body,key)).json();
  assert.equal(replay.batchId,batch.batchId);
  assert.equal(replay.invitations.length,2);
  assert.equal((await call('/invitations',{...body,fingerprint:'0'.repeat(64)},key)).status,409);
  assert.equal((await db.pool.query(
    'SELECT count(*) FROM account_links l JOIN users u ON u.id=l.user_id WHERE u.email=ANY($1::text[])',
    [[ana.email,company.email]],
  )).rows[0].count,'0');

  const invitations = app.get(ClientInvitations);
  const wait = async (predicate) => {
    for(let attempt=0;attempt<50;attempt++){
      if(await predicate()) return;
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    assert.fail('No se completó el envío local');
  };
  await invitations.deliverNext();
  await invitations.deliverNext();
  await wait(()=>letter(ana.email,'invite')&&letter(company.email,'invite'));
  const initialToken = letter(ana.email,'invite');
  const resolveOriginal = source.resolve.bind(source);
  source.resolve = async (ids) => (await resolveOriginal(ids)).map(row=>row.accountId===ana.accountId?{...row,email:'cambio@example.test'}:row);
  try {
    assert.equal((await post('invitation/accept',{token:initialToken,password})).status,401);
  } finally { source.resolve = resolveOriginal; }
  const result = await post('invitation/accept',{token:initialToken,password});
  assert.equal(result.status,204);
  assert.equal((await post('invitation/accept',{token:initialToken,password})).status,401);
  const link = await db.pool.query('SELECT l.account_id FROM account_links l JOIN users u ON u.id=l.user_id WHERE u.email=$1',[ana.email]);
  assert.equal(link.rows[0].account_id,ana.accountId);
  const same = await (await call('/invitations/preview',{accountIds:[ana.accountId]})).json();
  assert.equal(same.rows[0].eligibility,'already_activated');

  const companyInvitation = batch.invitations.find(row=>row.email===company.email);
  const oldToken = letter(company.email,'invite');
  await wait(async()=> (await db.pool.query('SELECT status FROM client_invitations WHERE id=$1',[companyInvitation.id])).rows[0].status==='sent');
  assert.equal((await call('/invitations/'+companyInvitation.id+'/resend',{})).status,204);
  assert.equal((await post('invitation/accept',{token:oldToken,password})).status,401);
  await invitations.deliverNext();
  await wait(()=>letter(company.email,'invite')!==oldToken);
  await wait(async()=> (await db.pool.query('SELECT status FROM client_invitations WHERE id=$1',[companyInvitation.id])).rows[0].status==='sent');
  assert.equal((await call('/invitations/'+companyInvitation.id+'/cancel',{})).status,204);
  assert.equal((await post('invitation/accept',{token:letter(company.email,'invite'),password})).status,401);
  assert.equal((await db.pool.query('SELECT count(*) FROM account_links l JOIN users u ON u.id=l.user_id WHERE u.email=$1',[company.email])).rows[0].count,'0');
  const status = await (await call('/invitations')).json();
  assert.ok(status.invitations.some(row=>row.email===ana.email&&row.status==='accepted'));
  assert.ok(status.invitations.some(row=>row.email===company.email&&row.status==='cancelled'));
  assert.ok(status.invitations.every(row=>!('tokenDigest' in row)&&!('token_digest' in row)));

  const candidates = await Promise.all(shared.map(row=>call('/invitations/preview',{accountIds:[row.accountId]}).then(r=>r.json())));
  assert.ok(candidates.every(row=>row.eligible));
  const raced = await Promise.all(candidates.map((row,index)=>call('/invitations',{
    accountIds:[shared[index].accountId],fingerprint:row.fingerprint,
  },randomUUID())));
  assert.deepEqual(raced.map(row=>row.status).sort(),[202,409]);
});

test('configuración Salesforce: solo Admin, cifrado, vigencia y prueba previa al reemplazo', async (t) => {
  const { Config } = require('../dist/config');
  const { SalesforceConnection } = require('../dist/salesforce/connection');
  const { SalesforceTransport, unavailable } = require('../dist/salesforce/transport');
  const email = 'sf-config-admin@example.test';
  await app.get(Passwords).inviteAdmin(email);
  assert.equal((await post('invitation/accept',{token:letter(email,'invite'),password})).status,204);
  const adminTokens=await session(email);
  const clientTokens=await session(await setup());
  const root=base+'/admin/salesforce';
  const headers=bearer(adminTokens.accessToken);
  const operation=(body,path='')=>fetch(root+path,{method:body===undefined?'GET':'POST',
    headers:{...headers,...(body===undefined?{}:{'content-type':'application/json'})},
    ...(body===undefined?{}:{body:JSON.stringify(body)})});
  assert.equal((await fetch(root)).status,401);
  assert.equal((await fetch(root,{headers:bearer(clientTokens.accessToken)})).status,403);
  assert.equal((await fetch(root,{method:'POST',headers:{...bearer(clientTokens.accessToken),'content-type':'application/json'},body:'{}'})).status,403);
  const initial=await (await operation()).json();
  assert.equal(initial.configured,false);
  assert.equal(initial.editable,true);

  const transport=app.get(SalesforceTransport);
  const verified=[];
  t.mock.method(transport,'authorizeCredentials',async settings=>{
    verified.push(settings);
    if(settings.id==='invalid-consumer') throw unavailable();
    return {origin:settings.origin,accessToken:'synthetic-token-not-returned'};
  });
  const input={origin:'https://fixture.my.salesforce.com/',consumerKey:'fixture-consumer-key',consumerSecret:'fixture-consumer-secret',revision:null};
  const invalidHosts=[
    'http://fixture.my.salesforce.com',
    'https://127.0.0.1',
    'https://fixture.my.salesforce.com.evil.test',
    'https://fixture.my.salesforce.com@evil.test',
    'https://fixture.my.salesforce.com/services/oauth2/token',
    'https://fixture.my.salesforce.com:444',
  ];
  for(const origin of invalidHosts) {
    const denied=await operation({...input,origin});
    assert.equal(denied.status,400);
    assert.equal((await denied.json()).code,'SALESFORCE_INVALID_ORIGIN');
  }
  assert.equal(verified.length,0);
  const first=await operation(input);
  assert.equal(first.status,200);
  const firstStatus=await first.json();
  assert.equal(firstStatus.origin,'https://fixture.my.salesforce.com');
  assert.equal(firstStatus.source,'database');
  assert.equal(firstStatus.consumerKeyHint,'-key');
  assert.ok(!JSON.stringify(firstStatus).includes(input.consumerSecret));
  assert.ok(!JSON.stringify(firstStatus).includes(input.consumerKey));
  const row=(await db.pool.query('SELECT * FROM salesforce_connection')).rows[0];
  assert.ok(!row.ciphertext.includes(Buffer.from(input.consumerSecret)));
  assert.ok(!row.ciphertext.includes(Buffer.from(input.consumerKey)));
  assert.equal(row.iv.length,12);
  assert.equal(row.auth_tag.length,16);
  const connection=app.get(SalesforceConnection);
  assert.deepEqual(await connection.credentials(),{origin:firstStatus.origin,id:input.consumerKey,secret:input.consumerSecret});

  const bad=await operation({...input,consumerKey:'invalid-consumer',revision:firstStatus.revision});
  assert.equal(bad.status,503);
  assert.equal((await (await operation()).json()).revision,firstStatus.revision);
  assert.equal((await connection.credentials()).secret,input.consumerSecret);
  const before=verified.length;
  const stale=await operation(input);
  assert.equal(stale.status,409);
  assert.equal(verified.length,before);
  const updated=await operation({...input,consumerKey:'replacement-key',consumerSecret:'replacement-secret',revision:firstStatus.revision});
  assert.equal(updated.status,200);
  const updatedStatus=await updated.json();
  assert.notEqual(updatedStatus.revision,firstStatus.revision);
  await transport.authorize();
  assert.equal(verified.at(-1).id,'replacement-key');
  assert.equal(verified.at(-1).secret,'replacement-secret');

  const testResult=await operation({},'/test');
  assert.equal(testResult.status,200);
  const checked=await testResult.json();
  assert.equal(checked.connected,true);
  assert.ok(!JSON.stringify(checked).includes('synthetic-token-not-returned'));

  const config=app.get(Config);
  const provider=config.salesforce;
  config.salesforce='real';
  try {
    const other=await operation({...input,origin:'https://other.my.salesforce.com',revision:updatedStatus.revision});
    assert.equal(other.status,409);
    assert.equal((await other.json()).code,'SALESFORCE_ORIGIN_LOCKED');
  } finally {config.salesforce=provider;}
  const latest=(await db.pool.query('SELECT ciphertext FROM salesforce_connection')).rows[0].ciphertext;
  const corrupted=Buffer.from(latest);corrupted[0]^=1;
  await db.pool.query('UPDATE salesforce_connection SET ciphertext=$1',[corrupted]);
  try {
    await assert.rejects(connection.credentials(),/SALESFORCE_CONFIG_UNAVAILABLE/);
  } finally {await db.pool.query('UPDATE salesforce_connection SET ciphertext=$1',[latest]);}
});

test('directorio administrativo de asesores: ficha local, foto y permisos', async () => {
  const email = 'advisor-management-admin@example.test';
  await app.get(Passwords).inviteAdmin(email);
  assert.equal((await post('invitation/accept',{token:letter(email,'invite'),password})).status,204);
  const adminTokens = await session(email);
  const clientTokens = await session(await setup());
  const root = base + '/admin/advisors';
  const call = (path='',body,headers=bearer(adminTokens.accessToken)) => fetch(root + path,{
    method:body===undefined?'GET':'POST',headers:{...headers,...(body===undefined?{}:{'content-type':'application/json'})},
    ...(body===undefined?{}:{body:JSON.stringify(body)}),
  });
  assert.equal((await call('',undefined,{})).status,401);
  assert.equal((await call('',undefined,bearer(clientTokens.accessToken))).status,403);
  const page=await (await call('?q=Segundo')).json();
  const row=page.advisors[0];
  assert.equal(row.email,'segundo@example.test');
  const path='/'+row.salesforceId;
  // El directorio puede contener un propietario cuya ficha todavía no existe.
  await db.pool.query('DELETE FROM advisors WHERE email=$1',[row.email]);
  assert.equal((await call(path+'/profile',{},bearer(clientTokens.accessToken))).status,403);
  assert.equal((await call(path+'/profile',{name:'No autorizado'})).status,400);
  const initialized=await Promise.all([call(path+'/profile',{}),call(path+'/profile',{})]);
  assert.deepEqual(initialized.map(result=>result.status),[200,200]);
  const profiles=await Promise.all(initialized.map(result=>result.json()));
  assert.equal(profiles[0].profile.id,profiles[1].profile.id);
  assert.equal(profiles[0].profile.name,row.name);
  assert.equal(profiles[0].profile.email,row.email);
  assert.equal(profiles[0].profile.active,row.salesforceActive);
  const input={name:'Segundo Asesor Actualizado',phone:'02 111 1111',mobile:'+593999000001',active:true};
  assert.equal((await call(path,input,bearer(clientTokens.accessToken))).status,403);
  assert.equal((await call(path,{...input,email:'invalid@example.test'})).status,400);
  const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2ioAAAAASUVORK5CYII=';
  assert.equal((await call(path+'/photo',{base64:'invalid'})).status,400);
  assert.equal((await call(path+'/photo',{base64:png})).status,204);
  assert.equal((await call(path,input)).status,204);
  const current=(await (await call('?q=Segundo')).json()).advisors[0];
  assert.equal(current.profile.name,input.name);
  assert.equal(current.profile.hasPhoto,true);
  const photoPath='/photo/'+current.profile.id;
  assert.equal((await call(photoPath,undefined,bearer(clientTokens.accessToken))).status,403);
  const photo=await call(photoPath);
  assert.equal(photo.headers.get('content-type'),'image/png');
  assert.deepEqual(Buffer.from(await photo.arrayBuffer()),Buffer.from(png,'base64'));
  assert.equal((await call(path,{...input,active:false})).status,204);
  const inactive=(await (await call('?q=Segundo')).json()).advisors[0];
  assert.equal(inactive.profile.active,false);
  assert.equal(inactive.profile.hasPhoto,true);
  const retained=await (await call(path+'/profile',{})).json();
  assert.equal(retained.profile.id,profiles[0].profile.id);
  assert.equal(retained.profile.name,input.name);
  assert.equal(retained.profile.active,false);
  assert.equal(retained.profile.hasPhoto,true);
  assert.equal((await call(path+'/photo',{base64:null})).status,204);
  assert.equal((await call(photoPath)).status,404);
});

test('Postmark administrativo: configuración cifrada, modo de envío y prueba explícita', async (t) => {
  const { PostmarkApi } = require('../dist/mail/postmark-api');
  const { MailConnection } = require('../dist/mail/connection');
  const { ResendApi } = require('../dist/mail/resend-api');
  const { GoogleWorkspaceApi } = require('../dist/mail/google-workspace-api');
  const { ConfiguredMail } = require('../dist/mail/mail');
  const { Config } = require('../dist/config');
  const { ServiceUnavailableException } = require('@nestjs/common');
  const email='mail-admin@example.test';
  await app.get(Passwords).inviteAdmin(email);
  assert.equal((await post('invitation/accept',{token:letter(email,'invite'),password})).status,204);
  const adminTokens=await session(email),clientTokens=await session(await setup());
  const root=base+'/admin/postmark';
  const call=(path='',body,headers=bearer(adminTokens.accessToken))=>fetch(root+path,{
    method:body===undefined?'GET':'POST',
    headers:{...headers,...(body===undefined?{}:{'content-type':'application/json'})},
    ...(body===undefined?{}:{body:JSON.stringify(body)}),
  });
  assert.equal((await call('',undefined,{})).status,401);
  assert.equal((await call('',undefined,bearer(clientTokens.accessToken))).status,403);
  const api=app.get(PostmarkApi), connection=app.get(MailConnection);
  const verified=[], sent=[];
  t.mock.method(api,'verify',async token=>{
    verified.push(token);
    if(token==='invalid')throw new ServiceUnavailableException('MAIL_UNAVAILABLE');
  });
  t.mock.method(api,'send',async (settings,to,subject,text)=>{sent.push({settings,to,subject,text});});
  const input={sender:'sender@example.test',serverToken:'postmark-fixture-secret',enabled:false,revision:null};
  assert.equal((await call('',input,bearer(clientTokens.accessToken))).status,403);
  const saved=await call('',input);
  assert.equal(saved.status,200);
  const status=await saved.json();
  assert.equal(status.provider,'mock');
  assert.equal(status.configured,true);
  assert.ok(!JSON.stringify(status).includes(input.serverToken));
  assert.equal(await connection.deliveryCredentials(),null);
  assert.equal(sent.length,0);
  const encrypted=(await db.pool.query("SELECT ciphertext,iv,auth_tag FROM mail_connections WHERE provider='postmark'")).rows[0];
  assert.ok(!encrypted.ciphertext.includes(Buffer.from(input.serverToken)));
  assert.equal(encrypted.iv.length,12);
  assert.equal(encrypted.auth_tag.length,16);

  assert.equal((await call('/test',{recipient:'recipient@example.test'},bearer(clientTokens.accessToken))).status,403);
  assert.equal((await call('/test',{recipient:'recipient@example.test'})).status,200);
  assert.equal(sent[0].to,'recipient@example.test');
  assert.equal(sent[0].settings.from,input.sender);
  assert.equal(sent[0].settings.token,input.serverToken);
  const active=await call('',{sender:input.sender,enabled:true,revision:status.revision});
  assert.equal(active.status,200);
  const activeStatus=await active.json();
  assert.equal(activeStatus.provider,'postmark');
  assert.deepEqual(await connection.deliveryCredentials(),{provider:'postmark',settings:{from:input.sender,token:input.serverToken}});
  await new ConfiguredMail(app.get(Config),connection,api,app.get(ResendApi),app.get(GoogleWorkspaceApi)).send('dest@example.test','otp','123456');
  assert.equal(sent.at(-1).to,'dest@example.test');
  assert.match(sent.at(-1).text,/123456/);

  const invalid=await call('',{...input,serverToken:'invalid',enabled:true,revision:activeStatus.revision});
  assert.equal(invalid.status,503);
  assert.equal((await (await call()).json()).revision,activeStatus.revision);
  assert.equal((await connection.deliveryCredentials()).settings.token,input.serverToken);
  assert.equal((await call('',input)).status,409);
  const config=app.get(Config);
  const old=config.production;
  config.production=true;
  try {
    assert.equal((await call('',{sender:input.sender,enabled:false,revision:activeStatus.revision})).status,400);
  }finally{config.production=old;}
  assert.equal((await call('',{sender:input.sender,enabled:false,revision:activeStatus.revision})).status,200);
  assert.equal(await connection.deliveryCredentials(),null);
});

test('Resend administrativo: prueba explícita y alternancia conserva las dos credenciales', async (t) => {
  const { MailConnection } = require('../dist/mail/connection');
  const { ResendApi } = require('../dist/mail/resend-api');
  const { GoogleWorkspaceApi } = require('../dist/mail/google-workspace-api');
  const { PostmarkApi } = require('../dist/mail/postmark-api');
  const { ConfiguredMail } = require('../dist/mail/mail');
  const { Config } = require('../dist/config');
  const email='resend-admin@example.test';
  await app.get(Passwords).inviteAdmin(email);
  assert.equal((await post('invitation/accept',{token:letter(email,'invite'),password})).status,204);
  const adminTokens=await session(email),clientTokens=await session(await setup());
  const root=base+'/admin';
  const call=(path,body,headers=bearer(adminTokens.accessToken))=>fetch(root+path,{
    method:body===undefined?'GET':'POST',
    headers:{...headers,...(body===undefined?{}:{'content-type':'application/json'})},
    ...(body===undefined?{}:{body:JSON.stringify(body)}),
  });
  const resend=app.get(ResendApi), postmark=app.get(PostmarkApi), connection=app.get(MailConnection);
  const sent=[];
  t.mock.method(resend,'send',async (settings,to,subject,text)=>{sent.push({settings,to,subject,text});});
  t.mock.method(postmark,'verify',async()=>{});
  assert.equal((await call('/resend',undefined,{})).status,401);
  assert.equal((await call('/resend',undefined,bearer(clientTokens.accessToken))).status,403);
  const input={sender:'onboarding@resend.dev',serverToken:'re_fixture-secret',enabled:false,revision:null};
  const saved=await call('/resend',input);
  assert.equal(saved.status,200);
  const status=await saved.json();
  assert.equal(status.provider,'mock');
  assert.equal(status.verifiedAt,null);
  assert.ok(!JSON.stringify(status).includes(input.serverToken));
  assert.equal(sent.length,0);
  assert.equal((await call('/resend/test',{recipient:'test@example.test'})).status,200);
  assert.equal(sent.length,1);
  const verified=await (await call('/resend')).json();
  assert.ok(verified.verifiedAt);
  assert.equal(sent[0].settings.token,input.serverToken);
  assert.equal(sent[0].to,'test@example.test');
  const active=await call('/resend',{sender:input.sender,enabled:true,revision:status.revision});
  assert.equal(active.status,200);
  const activeStatus=await active.json();
  assert.equal(activeStatus.provider,'resend');
  assert.equal(activeStatus.verifiedAt,verified.verifiedAt);
  await new ConfiguredMail(app.get(Config),connection,postmark,resend,app.get(GoogleWorkspaceApi)).send('test@example.test','otp','123456');
  assert.match(sent.at(-1).text,/123456/);
  assert.deepEqual(await connection.deliveryCredentials(),{provider:'resend',settings:{from:input.sender,token:input.serverToken}});

  const postmarkStatus=await (await call('/postmark')).json();
  assert.equal(postmarkStatus.configured,true);
  assert.equal(postmarkStatus.provider,'resend');
  assert.equal((await call('/postmark',{sender:postmarkStatus.sender,enabled:true,revision:postmarkStatus.revision})).status,200);
  const retained=await (await call('/resend')).json();
  assert.equal(retained.configured,true);
  assert.equal(retained.provider,'postmark');
  assert.equal(retained.verifiedAt,verified.verifiedAt);
  const pm=await (await call('/postmark')).json();
  assert.equal((await call('/postmark',{sender:pm.sender,enabled:false,revision:pm.revision})).status,200);
  assert.equal(await connection.deliveryCredentials(),null);
});

test('Google Workspace administrativo normaliza la contraseña de aplicación y activa un único proveedor', async (t) => {
  const { MailConnection } = require('../dist/mail/connection');
  const { GoogleWorkspaceApi } = require('../dist/mail/google-workspace-api');
  const { PostmarkApi } = require('../dist/mail/postmark-api');
  const { ResendApi } = require('../dist/mail/resend-api');
  const { ConfiguredMail } = require('../dist/mail/mail');
  const { Config } = require('../dist/config');
  const { ServiceUnavailableException } = require('@nestjs/common');
  const email='google-admin@example.test';
  await app.get(Passwords).inviteAdmin(email);
  assert.equal((await post('invitation/accept',{token:letter(email,'invite'),password})).status,204);
  const tokens=await session(email),clientTokens=await session(await setup());
  const root=base+'/admin';
  const call=(path,body,headers=bearer(tokens.accessToken))=>fetch(root+path,{
    method:body===undefined?'GET':'POST',
    headers:{...headers,...(body===undefined?{}:{'content-type':'application/json'})},
    ...(body===undefined?{}:{body:JSON.stringify(body)}),
  });
  const google=app.get(GoogleWorkspaceApi), postmark=app.get(PostmarkApi), resend=app.get(ResendApi), connection=app.get(MailConnection);
  const verified=[],sent=[];
  t.mock.method(google,'verify',async settings=>{
    verified.push(settings);
    if(settings.token==='invalidinvalidxx') throw new ServiceUnavailableException('MAIL_UNAVAILABLE');
  });
  t.mock.method(google,'send',async (settings,to,subject,text)=>{sent.push({settings,to,subject,text});});
  t.mock.method(postmark,'verify',async()=>{});
  const pm=await (await call('/postmark')).json();
  assert.equal((await call('/postmark',{sender:pm.sender,enabled:true,revision:pm.revision})).status,200);
  const appPassword='abcd efgh ijkl mnop';
  const input={sender:'notifications@example.test',serverToken:appPassword,enabled:false,revision:null};
  assert.equal((await call('/google',undefined,{})).status,401);
  assert.equal((await call('/google',input,bearer(clientTokens.accessToken))).status,403);
  assert.equal((await call('/google',{...input,serverToken:'short'})).status,400);
  const saved=await call('/google',input);
  assert.equal(saved.status,200);
  const status=await saved.json();
  assert.equal(status.provider,'postmark');
  assert.equal(status.configured,true);
  assert.ok(status.verifiedAt);
  assert.ok(!JSON.stringify(status).includes('abcdefghijklmnop'));
  assert.deepEqual(verified[0],{from:input.sender,token:'abcdefghijklmnop'});
  assert.equal(sent.length,0);
  assert.equal((await call('/google/test',{recipient:'test@example.test'})).status,200);
  assert.equal(sent[0].to,'test@example.test');
  const active=await call('/google',{sender:input.sender,enabled:true,revision:status.revision});
  assert.equal(active.status,200);
  const activeStatus=await active.json();
  assert.equal(activeStatus.provider,'google');
  assert.deepEqual(await connection.deliveryCredentials(),{provider:'google',settings:{from:input.sender,token:'abcdefghijklmnop'}});
  await new ConfiguredMail(app.get(Config),connection,postmark,resend,google).send('test@example.test','otp','123456');
  assert.match(sent.at(-1).text,/123456/);
  assert.equal((await (await call('/postmark')).json()).provider,'google');
  assert.equal((await (await call('/resend')).json()).provider,'google');
  assert.equal((await call('/google',{...input,serverToken:'invalidinvalidxx',enabled:true,revision:activeStatus.revision})).status,503);
  assert.equal((await connection.deliveryCredentials()).settings.token,'abcdefghijklmnop');
  const delivery=await db.pool.query('SELECT provider FROM mail_delivery');
  assert.deepEqual(delivery.rows,[{provider:'google'}]);
});

test('logotipo de correo: solo Admin puede cambiarlo, probarlo y restaurarlo con revisión vigente', async (t) => {
  const { GoogleWorkspaceApi } = require('../dist/mail/google-workspace-api');
  const email = 'logo-admin@example.test';
  await app.get(Passwords).inviteAdmin(email);
  assert.equal((await post('invitation/accept', { token: letter(email, 'invite'), password })).status, 204);
  const tokens = await session(email);
  const client = await session(await setup());
  const root = base + '/admin/mail/logo';
  const call = (body, headers = bearer(tokens.accessToken)) => fetch(root, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { ...headers, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  assert.equal((await call(undefined, {})).status, 401);
  assert.equal((await call(undefined, bearer(client.accessToken))).status, 403);
  const original = await (await call()).json();
  assert.equal(original.custom, false);
  assert.equal(original.type, 'image/png');
  const publicLogo = () => fetch(base + '/branding/logo');
  const originalImage = await publicLogo();
  assert.equal(originalImage.status, 200);
  assert.equal(originalImage.headers.get('content-type'), 'image/png');
  assert.equal(originalImage.headers.get('cache-control'), 'no-store');
  assert.equal(Buffer.from(await originalImage.arrayBuffer()).toString('base64'), original.base64);
  const base64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2ioAAAAASUVORK5CYII=';
  assert.equal((await call({ base64, revision: original.revision }, bearer(client.accessToken))).status, 403);
  assert.equal((await call({ base64: Buffer.from('<svg/>').toString('base64'), revision: original.revision })).status, 400);
  const updated = await (await call({ base64, revision: original.revision })).json();
  assert.equal(updated.custom, true);
  assert.equal(updated.base64, base64);
  assert.notEqual(updated.revision, original.revision);
  assert.deepEqual(await (await call()).json(), updated);
  assert.equal(Buffer.from(await (await publicLogo()).arrayBuffer()).toString('base64'), base64);
  assert.equal((await call({ base64: null, revision: original.revision })).status, 409);
  const google = app.get(GoogleWorkspaceApi);
  const messages = [];
  t.mock.method(google, 'send', async (_settings, to, subject, text, content) => { messages.push({ to, subject, text, content }); });
  const testResponse = await fetch(base + '/admin/google/test', {
    method: 'POST', headers: { ...bearer(tokens.accessToken), 'content-type': 'application/json' },
    body: JSON.stringify({ recipient: 'test@example.test' }),
  });
  assert.equal(testResponse.status, 200);
  assert.equal(messages[0].content.logo.bytes.toString('base64'), base64);
  assert.match(messages[0].content.html, /Prueba de correo/);
  const restored = await (await call({ base64: null, revision: updated.revision })).json();
  assert.equal(restored.custom, false);
  assert.equal(restored.base64, original.base64);
  assert.equal(Buffer.from(await (await publicLogo()).arrayBuffer()).toString('base64'), original.base64);
});
