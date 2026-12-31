import 'reflect-metadata';
import { isEmail } from 'class-validator';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app';
import { Passwords } from './auth/passwords';
import { Database, audit } from './database';
import { accountPattern } from './portfolio/portfolio';
import { linkAccount, unlinkAccount } from './authorization/links';

async function main() {
  const args = process.argv.slice(2),
    [action, address, account] = args;
  const email = address?.trim().toLowerCase();
  const needsAccount = ['invite', 'link', 'unlink'].includes(action ?? '');
  const needsOtpChoice = action === 'set-admin-otp';
  const actions = [
    'invite',
    'invite-admin',
    'bootstrap-admin',
    'set-admin-otp',
    'deactivate',
    'link',
    'unlink',
  ];
  if (
    !email ||
    !isEmail(email) ||
    email.length > 254 ||
    !actions.includes(action ?? '') ||
    args.length !== (needsAccount || needsOtpChoice ? 3 : 2) ||
    (needsAccount && (!account || !accountPattern.test(account))) ||
    (needsOtpChoice && !['on', 'off'].includes(account ?? ''))
  )
    throw new Error('argumentos');
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
    abortOnError: false,
  });
  try {
    if (action === 'invite') await app.get(Passwords).invite(email, account!);
    else if (action === 'invite-admin') await app.get(Passwords).inviteAdmin(email);
    else if (action === 'bootstrap-admin') await app.get(Passwords).bootstrapAdmin(email);
    else if (action === 'set-admin-otp')
      await app.get(Passwords).setAdminOtp(email, account === 'on');
    else
      await app.get(Database).transaction(async (c) => {
        const found = await c.query('SELECT id,role,active FROM users WHERE email=$1 FOR UPDATE', [
          email,
        ]);
        const user = found.rows[0];
        if (!user) throw new Error();
        if (action === 'deactivate')
          await c.query('UPDATE users SET active=false WHERE id=$1', [user.id]);
        else {
          if (user.role !== 'client') throw new Error('ROLE_CONFLICT');
          if (action === 'link') {
            if (!user.active) throw new Error();
            await linkAccount(c, user.id, account!, true);
          } else await unlinkAccount(c, user.id, account!);
        }
        await audit(c, 'admin.' + action, user.id);
      });
    console.log('Operación completada.');
  } finally {
    await app.close();
  }
}
void main().catch(() => {
  console.error(
    'Operación administrativa fallida. Verifica argumentos, perfil, cuenta única y configuración.',
  );
  process.exitCode = 1;
});
