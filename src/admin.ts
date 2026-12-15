import 'reflect-metadata';
import { isEmail } from 'class-validator';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app';
import { Passwords } from './auth/passwords';
import { Database, audit } from './database';
import { accountPattern } from './portfolio/portfolio';

async function main() {
  const [action, address, account] = process.argv.slice(2);
  const email = address?.trim().toLowerCase();
  if (
    !email ||
    !isEmail(email) ||
    email.length > 254 ||
    !['invite', 'deactivate', 'link', 'unlink'].includes(action ?? '') ||
    (action !== 'deactivate' && (!account || !accountPattern.test(account)))
  ) {
    throw new Error('argumentos');
  }
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
    abortOnError: false,
  });
  try {
    if (action === 'invite') await app.get(Passwords).invite(email, account!);
    else
      await app.get(Database).transaction(async (c) => {
        const found = await c.query('SELECT id FROM users WHERE email=$1 FOR UPDATE', [email]);
        if (!found.rowCount) throw new Error();
        const user = found.rows[0].id;
        if (action === 'deactivate')
          await c.query('UPDATE users SET active=false WHERE id=$1', [user]);
        else if (action === 'link')
          await c.query(
            `INSERT INTO account_links(user_id,account_id) VALUES ($1,$2)
        ON CONFLICT(user_id,account_id) DO UPDATE SET active=true`,
            [user, account],
          );
        else
          await c.query(
            'UPDATE account_links SET active=false WHERE user_id=$1 AND account_id=$2',
            [user, account],
          );
        await audit(c, 'admin.' + action, user);
      });
    console.log('Operación completada.');
  } finally {
    await app.close();
  }
}
void main().catch(() => {
  console.error('Operación administrativa fallida. Verifica argumentos y configuración.');
  process.exitCode = 1;
});
