import { ConflictException } from '@nestjs/common';
import { PoolClient } from 'pg';
import { idPattern } from '../portfolio/portfolio';
import { id18 } from '../salesforce/real';

const canonical = (id: string) => (idPattern.test(id) ? id18(id) : id);

// El llamador debe bloquear primero la fila del usuario. La BD impone además UNIQUE(user_id).
export async function linkAccount(
  c: PoolClient,
  user: string,
  account: string,
  reactivate = false,
) {
  const reserved = await c.query(
    "SELECT 1 FROM client_invitations WHERE user_id=$1 AND status IN ('pending','sending','sent','unconfirmed','blocked')",
    [user],
  );
  if (reserved.rowCount) throw new ConflictException('INVITATION_STATE_CONFLICT');
  const found = await c.query<{ account_id: string; active: boolean }>(
    'SELECT account_id,active FROM account_links WHERE user_id=$1 FOR UPDATE',
    [user],
  );
  const current = found.rows[0];
  if (current) {
    if (canonical(current.account_id) !== canonical(account))
      throw new ConflictException('ACCOUNT_ALREADY_LINKED');
    if (!current.active && !reactivate) throw new ConflictException('ACCOUNT_LINK_INACTIVE');
    if (!current.active)
      await c.query('UPDATE account_links SET active=true WHERE user_id=$1', [user]);
    return;
  }
  await c.query('INSERT INTO account_links(user_id,account_id) VALUES ($1,$2)', [
    user,
    canonical(account),
  ]);
}

export async function unlinkAccount(c: PoolClient, user: string, account: string) {
  const found = await c.query<{ account_id: string }>(
    'SELECT account_id FROM account_links WHERE user_id=$1 FOR UPDATE',
    [user],
  );
  const current = found.rows[0];
  if (!current || canonical(current.account_id) !== canonical(account))
    throw new ConflictException('ACCOUNT_NOT_LINKED');
  await c.query('UPDATE account_links SET active=false WHERE user_id=$1', [user]);
}
