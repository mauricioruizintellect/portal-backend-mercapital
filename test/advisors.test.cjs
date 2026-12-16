const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, writeFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { SalesforceAdvisorOwner } = require('../dist/advisors/real');
const { photoType, readPhoto, advisorPhotoLimit } = require('../dist/advisors/photo');
const { advisorEmail } = require('../dist/advisors/advisor');
const account = '001Su00000AbCdEIAV';
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2ioAAAAASUVORK5CYII=',
  'base64',
);
function source(body) {
  return new SalesforceAdvisorOwner({
    authorize: async () => 'temporary',
    apexGet: async (_token, path, params) => {
      assert.equal(path, '/mercapital/v1/mi-asesor');
      assert.deepEqual(params, { accountId: account });
      return body;
    },
  });
}
test('asesor: fuente real solo usa cuenta y normaliza el correo del Owner', async () => {
  assert.equal(
    await source({ accountId: account, ownerEmail: ' ASESOR@example.test ' }).email(account),
    'asesor@example.test',
  );
  assert.equal(await source({ accountId: account, ownerEmail: null }).email(account), null);
  assert.equal(advisorEmail(' Asesor@example.test '), 'asesor@example.test');
});
test('asesor: cuenta ajena y correo malformado fallan sin fallback local', async () => {
  for (const body of [
    { accountId: '001000000000001AAA', ownerEmail: 'asesor@example.test' },
    { accountId: account, ownerEmail: 'invalid' },
    { accountId: account },
    { accountId: account, ownerEmail: 42 },
  ]) {
    await assert.rejects(source(body).email(account), /SALESFORCE_UNAVAILABLE/);
  }
  await assert.rejects(source({}).email('invalid'), /SALESFORCE_UNAVAILABLE/);
});
test('asesor: carga acotada, firmas de imagen y rechazo de SVG o HTML', async () => {
  assert.equal(photoType(png), 'image/png');
  for (const bytes of [
    Buffer.from('<svg></svg>'),
    Buffer.from('<html></html>'),
    Buffer.alloc(0),
    Buffer.alloc(advisorPhotoLimit + 1),
  ])
    assert.throws(() => photoType(bytes));
  const folder = await mkdtemp(join(tmpdir(), 'advisor-photo-'));
  try {
    const path = join(folder, 'foto.png');
    await writeFile(path, png);
    assert.deepEqual(await readPhoto(path), png);
    await writeFile(path, Buffer.alloc(advisorPhotoLimit + 1));
    await assert.rejects(readPhoto(path), /INVALID_PHOTO_SIZE/);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
