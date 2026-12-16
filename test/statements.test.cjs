const { test } = require('node:test');
const assert = require('node:assert/strict');
const { SalesforceTransport } = require('../dist/salesforce/transport');
const { SalesforceStatements } = require('../dist/documents/real');
const { statementPdf } = require('../dist/documents/pdf');
const config = {
  sf: { origin: 'https://fixture.my.salesforce.com', id: 'fixture', secret: 'fixture' },
};
const account = '001Su00000AbCdEIAV',
  document = '069000000000001AAA',
  version = '068000000000001AAA';
const data = {
  accountId: account,
  cortes: [
    {
      id: 'a01000000000001AAA',
      fechaCorte: '2026-06-15',
      archivos: [
        { contentDocumentId: document, titulo: 'Estado de Cuenta sintético', extension: 'pdf' },
      ],
    },
  ],
};
const json = (data, status = 200) => new Response(JSON.stringify(data), { status });
function setup(t, reply) {
  const calls = [];
  t.mock.method(global, 'fetch', async (url, init) => {
    if (init.method === 'POST') return json({ access_token: 'temporary' });
    calls.push(url);
    return reply(url);
  });
  return { calls, source: new SalesforceStatements(new SalesforceTransport(config)) };
}
test('estados: listado acotado por cuenta y cortes sin archivos', async (t) => {
  const { source, calls } = setup(t, () => json(data));
  const result = await source.list(account);
  assert.equal(calls[0].searchParams.get('accountId'), account);
  assert.equal(result.cuts[0].files[0].documentId, document);
  setup(t, () => json({ ...data, cortes: [] }));
  assert.deepEqual(await new SalesforceStatements(new SalesforceTransport(config)).list(account), {
    accountId: account,
    cuts: [],
  });
});
test('estados: respuestas inválidas o cruzadas fallan cerradas', async (t) => {
  for (const patch of [
    { accountId: '001000000000000AAA' },
    { cortes: null },
    { cortes: Array(4).fill(data.cortes[0]) },
    { cortes: [{ ...data.cortes[0], fechaCorte: '2026-02-30' }] },
    {
      cortes: [
        { ...data.cortes[0], archivos: [{ ...data.cortes[0].archivos[0], extension: 'html' }] },
      ],
    },
  ]) {
    const { source } = setup(t, () => json({ ...data, ...patch }));
    await assert.rejects(source.list(account), /SALESFORCE_UNAVAILABLE/);
  }
});
test('descarga: autorización por cuenta y documento precede al Blob fijo', async (t) => {
  const { source, calls } = setup(t, (url) =>
    url.pathname.endsWith('/VersionData')
      ? new Response('%PDF-1.4 fixture', {
          headers: { 'content-type': 'application/octet-stream' },
        })
      : json({
          accountId: account,
          documentId: document,
          versionId: version,
          size: 16,
          fileType: 'PDF',
        }),
  );
  const stream = await source.download(account, document);
  assert.equal(Buffer.concat(await Array.fromAsync(stream)).toString(), '%PDF-1.4 fixture');
  assert.equal(calls[0].searchParams.get('documentId'), document);
  assert.equal(
    calls[1].pathname,
    '/services/data/v66.0/sobjects/ContentVersion/' + version + '/VersionData',
  );
});
test('descarga: PDF ajeno, tamaño excesivo, tipo falso o versión inválida impiden leer el Blob', async (t) => {
  for (const patch of [
    { documentId: '069000000000002AAA' },
    { accountId: '001000000000000AAA' },
    { versionId: 'https://evil.test/file' },
    { size: 8388609 },
    { fileType: 'HTML' },
  ]) {
    const { source, calls } = setup(t, () =>
      json({
        accountId: account,
        documentId: document,
        versionId: version,
        size: 16,
        fileType: 'PDF',
        ...patch,
      }),
    );
    await assert.rejects(source.download(account, document), /SALESFORCE_UNAVAILABLE/);
    assert.equal(calls.length, 1);
  }
  const { source, calls } = setup(t, () => json({ code: 'STATEMENT_NOT_FOUND' }, 404));
  await assert.rejects(source.download(account, document), /STATEMENT_NOT_FOUND/);
  assert.equal(calls.length, 1);
});
test('PDF vacío se rechaza antes de devolver el stream y longitud truncada falla', async () => {
  await assert.rejects(
    statementPdf(new Response('', { headers: { 'content-type': 'application/pdf' } })),
    /DOCUMENT_UNAVAILABLE/,
  );
  const stream = await statementPdf(
    new Response('%PDF', {
      headers: { 'content-type': 'application/pdf', 'content-length': '99' },
    }),
  );
  await assert.rejects(async () => Array.fromAsync(stream), /DOCUMENT_UNAVAILABLE/);
});

test('PDF cancelado antes de consumirlo libera el lector remoto', async () => {
  let canceled = false;
  const body = new ReadableStream({
    pull(c) {
      c.enqueue(new Uint8Array([37, 80, 68, 70]));
    },
    cancel() {
      canceled = true;
    },
  });
  const stream = await statementPdf(
    new Response(body, { headers: { 'content-type': 'application/pdf' } }),
  );
  const closed = new Promise((resolve) => stream.once('close', resolve));
  stream.destroy();
  await closed;
  assert.equal(canceled, true);
});
