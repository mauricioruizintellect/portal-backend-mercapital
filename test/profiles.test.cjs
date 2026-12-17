const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
require('reflect-metadata');
const { Reflector } = require('@nestjs/core');
const { AccessGuard, Roles } = require('../dist/sessions/http');
const { Client } = require('pg');
const { randomBytes } = require('node:crypto');

test('perfiles: rutas Admin, Cliente y sin permiso explícito deniegan por defecto', async () => {
  class AdminController {}
  class ClientController {}
  class UnclassifiedController {}
  Roles('admin')(AdminController);
  Roles('client')(ClientController);
  let role = 'client';
  const guard = new AccessGuard(
    new Reflector(),
    { authenticate: async () => ({ user_id: 'synthetic', role }) },
    { origins: [] },
  );
  const context = (controller) => ({
    getHandler: () => function route() {},
    getClass: () => controller,
    switchToHttp: () => ({
      getRequest: () => ({
        method: 'GET',
        headers: { authorization: 'Bearer ' + 'a'.repeat(43) },
        body: { role: 'admin' },
      }),
    }),
  });
  assert.equal(await guard.canActivate(context(ClientController)), true);
  await assert.rejects(guard.canActivate(context(AdminController)), /ROLE_FORBIDDEN/);
  role = 'admin';
  assert.equal(await guard.canActivate(context(AdminController)), true);
  await assert.rejects(guard.canActivate(context(ClientController)), /ROLE_FORBIDDEN/);
  await assert.rejects(guard.canActivate(context(UnclassifiedController)), /ROLE_FORBIDDEN/);
});

test('migración fase 1: detecta vínculos múltiples sin elegir ni borrar cuentas', async () => {
  const target = process.env.TEST_DATABASE_URL;
  if (!target) throw Error('TEST_DATABASE_URL');
  if (!['localhost', '127.0.0.1'].includes(new URL(target).hostname))
    throw Error('LOCAL_DATABASE_REQUIRED');
  const c = new Client({ connectionString: target });
  const schema = 'profile_migration_' + randomBytes(10).toString('hex');
  await c.connect();
  let created = false;
  try {
    await c.query('CREATE SCHEMA ' + schema);
    created = true;
    await c.query('SET search_path TO ' + schema);
    await c.query(readFileSync('migrations/1797206400000_identity.sql', 'utf8'));
    const id = (
      await c.query("INSERT INTO users(email) VALUES('legacy@example.test') RETURNING id")
    ).rows[0].id;
    await c.query(
      "INSERT INTO account_links(user_id,account_id,active) VALUES($1,'DEMO-A',true),($1,'DEMO-B',false)",
      [id],
    );
    const migration = readFileSync('migrations/1797379201000_profiles_single_account.sql', 'utf8');
    await assert.rejects(c.query(migration), /PHASE1_ACCOUNT_LINK_CONFLICT/);
    assert.equal((await c.query('SELECT count(*) AS n FROM account_links')).rows[0].n, '2');
    assert.equal(
      (
        await c.query(
          "SELECT count(*) AS n FROM information_schema.columns WHERE table_schema=$1 AND table_name='users' AND column_name='role'",
          [schema],
        )
      ).rows[0].n,
      '0',
    );
    // La decisión de retirar una fila se simula solo en este esquema de prueba.
    await c.query("DELETE FROM account_links WHERE account_id='DEMO-B'");
    await c.query(migration);
    assert.equal(
      (await c.query('SELECT role FROM users WHERE id=$1', [id])).rows[0].role,
      'client',
    );
    await assert.rejects(
      c.query("INSERT INTO account_links(user_id,account_id) VALUES($1,'DEMO-C')", [id]),
      (e) => e.code === '23505',
    );
    await assert.rejects(
      c.query("UPDATE users SET role='admin' WHERE id=$1", [id]),
      /ADMIN_HAS_ACCOUNT_LINK/,
    );
  } finally {
    if (created) {
      await c.query('SET search_path TO public');
      await c.query('DROP SCHEMA ' + schema + ' CASCADE');
    }
    await c.end();
  }
});
