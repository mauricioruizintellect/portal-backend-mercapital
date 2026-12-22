import { BadRequestException, Injectable } from '@nestjs/common';
import { isEmail } from 'class-validator';
import { Pool, PoolClient } from 'pg';
import { Database } from '../database';
import { digest } from '../auth/credentials';
import { id18 } from '../salesforce/real';
import { SalesforceTransport, unavailable } from '../salesforce/transport';
import { soqlLiteral, soqlSearch } from '../salesforce/soql';

export const accountIdPattern = /^001[A-Za-z0-9]{12}(?:[A-Za-z0-9]{3})?$/;
export type AccountType = 'natural' | 'juridica' | 'unsupported';
export interface CatalogAccount {
  accountId: string;
  name: string;
  type: AccountType;
  email: string | null;
  ownerName?: string | null;
}
export interface CatalogPage {
  accounts: CatalogAccount[];
  nextAfter: string | null;
}
export abstract class ActivationSource {
  abstract search(query: string, after?: string): Promise<CatalogPage>;
  abstract resolve(ids: string[]): Promise<CatalogAccount[]>;
}

export function activationIds(ids: string[]) {
  const normalized = ids
    .map((id) => {
      if (!accountIdPattern.test(id)) throw new BadRequestException();
      return id18(id);
    })
    .sort();
  if (
    normalized.length < 1 ||
    normalized.length > 50 ||
    new Set(normalized).size !== normalized.length
  )
    throw new BadRequestException();
  return normalized;
}

function normalizeEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && isEmail(email) ? email : null;
}

function parseAccount(value: unknown): CatalogAccount {
  if (!value || typeof value !== 'object') throw unavailable();
  const row = value as Record<string, unknown>;
  if (
    typeof row.accountId !== 'string' ||
    !accountIdPattern.test(row.accountId) ||
    row.accountId.length !== 18 ||
    typeof row.name !== 'string' ||
    !row.name.trim() ||
    row.name.length > 255 ||
    typeof row.isPersonAccount !== 'boolean' ||
    !(row.recordType === null || typeof row.recordType === 'string') ||
    !(row.officialEmail === null || typeof row.officialEmail === 'string')
  )
    throw unavailable();
  const type = row.isPersonAccount
    ? 'natural'
    : row.recordType === 'Business'
      ? 'juridica'
      : 'unsupported';
  return {
    accountId: row.accountId,
    name: row.name,
    type,
    email: type === 'unsupported' ? null : normalizeEmail(row.officialEmail),
  };
}

const accountFields =
  'SELECT Id, Name, IsPersonAccount, RecordType.DeveloperName, PersonEmail, mc_email__c, Owner.Name FROM Account';

export class SalesforceActivationSource extends ActivationSource {
  constructor(private readonly transport: SalesforceTransport) {
    super();
  }

  private async load(conditions: string[], limit: number): Promise<CatalogAccount[]> {
    const query =
      accountFields +
      (conditions.length ? ' WHERE ' + conditions.join(' AND ') : '') +
      ' WITH USER_MODE ORDER BY Id LIMIT ' +
      limit;
    const records = await this.transport.query(await this.transport.authorize(), query);
    const accounts = records.map((row) => {
      const recordType = (row.RecordType as Record<string, unknown> | null)?.DeveloperName ?? null;
      const account = parseAccount({
        accountId: row.Id,
        name: row.Name,
        isPersonAccount: row.IsPersonAccount,
        recordType,
        officialEmail: row.IsPersonAccount
          ? row.PersonEmail
          : recordType === 'Business'
            ? row.mc_email__c
            : null,
      });
      const ownerName = (row.Owner as Record<string, unknown> | null)?.Name;
      return { ...account, ownerName: typeof ownerName === 'string' ? ownerName : null };
    });
    if (
      accounts.length > limit ||
      new Set(accounts.map((account) => account.accountId)).size !== accounts.length
    )
      throw unavailable();
    return accounts;
  }

  async search(query: string, after?: string) {
    const conditions: string[] = [];
    if (query.trim()) {
      const search = query.trim();
      const term = soqlSearch(search);
      const nameTerms = search.split(/\s+/).map((word) => 'Name LIKE ' + soqlSearch(word));
      const id = accountIdPattern.test(search) ? ' OR Id = ' + soqlLiteral(id18(search)) : '';
      conditions.push(
        '((' +
          nameTerms.join(' AND ') +
          ') OR (IsPersonAccount = true AND PersonEmail LIKE ' +
          term +
          ") OR (IsPersonAccount = false AND RecordType.DeveloperName = 'Business' AND mc_email__c LIKE " +
          term +
          ')' +
          id +
          ')',
      );
    }
    if (after) conditions.push('Id > ' + soqlLiteral(after));
    const records = await this.load(conditions, 51);
    const accounts = records.slice(0, 50);
    return { accounts, nextAfter: records.length > 50 ? accounts.at(-1)!.accountId : null };
  }

  async resolve(ids: string[]) {
    const accounts = await this.load(['Id IN (' + ids.map(soqlLiteral).join(',') + ')'], 50);
    if (accounts.some((account) => !ids.includes(account.accountId))) throw unavailable();
    return accounts;
  }
}

const fixtures: CatalogAccount[] = [
  {
    accountId: id18('001000000000001'),
    name: 'Ana Cliente',
    type: 'natural',
    email: 'ana.cliente@example.test',
  },
  {
    accountId: id18('001000000000002'),
    name: 'Inversiones del Pacífico',
    type: 'juridica',
    email: 'empresa@example.test',
  },
  {
    accountId: id18('001000000000003'),
    name: 'Carlos Cliente',
    type: 'natural',
    email: 'carlos.cliente@example.test',
  },
  { accountId: id18('001000000000004'), name: 'Cuenta sin correo', type: 'natural', email: null },
  {
    accountId: id18('001000000000005'),
    name: 'Cuenta con correo compartido A',
    type: 'natural',
    email: 'compartido@example.test',
  },
  {
    accountId: id18('001000000000006'),
    name: 'Cuenta con correo compartido B',
    type: 'juridica',
    email: 'compartido@example.test',
  },
  {
    accountId: id18('001000000000007'),
    name: 'Cuenta de tipo no habilitado',
    type: 'unsupported',
    email: null,
  },
];
export class MockActivationSource extends ActivationSource {
  async search(query: string, after?: string) {
    const term = query.trim().toLowerCase();
    const nameTerms = term.split(/\s+/);
    return {
      accounts: fixtures.filter(
        (account) =>
          (!after || account.accountId > after) &&
          (nameTerms.every((word) => account.name.toLowerCase().includes(word)) ||
            account.accountId.toLowerCase().includes(term) ||
            (account.email ?? '').toLowerCase().includes(term)),
      ),
      nextAfter: null,
    };
  }
  async resolve(ids: string[]) {
    return fixtures.filter((account) => ids.includes(account.accountId));
  }
}

export type Eligibility =
  | 'eligible'
  | 'not_found'
  | 'unsupported_type'
  | 'missing_email'
  | 'duplicate_email'
  | 'already_activated'
  | 'pending_invitation'
  | 'account_conflict'
  | 'inactive_user'
  | 'role_conflict';

export interface ActivationRow extends CatalogAccount {
  eligibility: Eligibility;
}
type LocalUser = {
  email: string;
  role: string;
  active: boolean;
  has_password: boolean;
  account_id: string | null;
  link_active: boolean | null;
  reserved_account: string | null;
};

const pendingStates = "('pending','sending','sent','unconfirmed','blocked')";

@Injectable()
export class ActivationCatalog {
  constructor(
    private readonly source: ActivationSource,
    private readonly db: Database,
  ) {}

  async check(
    accounts: CatalogAccount[],
    connection: Pool | PoolClient = this.db.pool,
    selection = false,
  ): Promise<ActivationRow[]> {
    const emails = [
      ...new Set(accounts.flatMap((account) => (account.email ? [account.email] : []))),
    ];
    const result = await connection.query<LocalUser>(
      `SELECT u.email,u.role,u.active,u.password_hash IS NOT NULL AS has_password,
         l.account_id,l.active AS link_active,i.account_id AS reserved_account
       FROM users u LEFT JOIN account_links l ON l.user_id=u.id
       LEFT JOIN client_invitations i ON i.user_id=u.id AND i.status IN ${pendingStates}
       WHERE u.email=ANY($1::text[])`,
      [emails],
    );
    return accounts.map((account) => {
      const user = result.rows.find((row) => row.email === account.email);
      let eligibility: Eligibility = 'eligible';
      if (account.type === 'unsupported') eligibility = 'unsupported_type';
      else if (!account.email) eligibility = 'missing_email';
      else if (selection && accounts.filter((row) => row.email === account.email).length > 1)
        eligibility = 'duplicate_email';
      else if (user?.role === 'admin') eligibility = 'role_conflict';
      else if (user && !user.active) eligibility = 'inactive_user';
      else if (user?.reserved_account)
        eligibility =
          user.reserved_account === account.accountId ? 'pending_invitation' : 'account_conflict';
      else if (user?.account_id)
        eligibility =
          !accountIdPattern.test(user.account_id) ||
          id18(user.account_id) !== account.accountId ||
          !user.link_active
            ? 'account_conflict'
            : user.has_password
              ? 'already_activated'
              : 'pending_invitation';
      else if (user?.has_password) eligibility = 'account_conflict';
      return { ...account, eligibility };
    });
  }

  async search(query: string, after?: string) {
    const page = await this.source.search(query.trim(), after);
    return { accounts: await this.check(page.accounts), nextAfter: page.nextAfter };
  }

  async resolve(ids: string[]) {
    const accounts = await this.source.resolve(ids);
    return ids.map((id) => accounts.find((account) => account.accountId === id) ?? null);
  }

  async preview(ids: string[]) {
    const resolved = await this.resolve(ids);
    const checked = await this.check(
      resolved.filter((row): row is CatalogAccount => row !== null),
      this.db.pool,
      true,
    );
    const rows: ActivationRow[] = ids.map(
      (id) =>
        checked.find((row) => row.accountId === id) ?? {
          accountId: id,
          name: 'Cuenta no disponible',
          type: 'unsupported',
          email: null,
          eligibility: 'not_found',
        },
    );
    return {
      rows,
      eligible: rows.every((row) => row.eligibility === 'eligible'),
      fingerprint: this.fingerprint(rows),
    };
  }

  fingerprint(accounts: CatalogAccount[]) {
    return digest(
      JSON.stringify(accounts.map((row) => [row.accountId, row.name, row.type, row.email])),
    ).toString('hex');
  }
}
