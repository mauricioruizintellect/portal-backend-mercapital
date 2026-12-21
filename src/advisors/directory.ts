import { ConflictException, NotFoundException } from '@nestjs/common';
import { advisorEmail } from './advisor';
import { SalesforceTransport, unavailable } from '../salesforce/transport';
import { soqlLiteral, soqlSearch } from '../salesforce/soql';

export const advisorIdPattern = /^005[A-Za-z0-9]{15}$/;
export interface DirectoryAdvisor {
  salesforceId: string;
  email: string | null;
  name: string;
  phone: string | null;
  mobile: string | null;
  salesforceActive: boolean;
}

export abstract class AdvisorDirectory {
  abstract search(
    q: string,
    after?: string,
  ): Promise<{ advisors: DirectoryAdvisor[]; nextAfter: string | null }>;
  abstract resolve(id: string): Promise<DirectoryAdvisor>;
}

const fields = 'SELECT Id, Name, Email, Phone, MobilePhone, IsActive FROM User';
const ownerFilter = 'Id IN (SELECT OwnerId FROM Account)';

function parseAdvisor(row: Record<string, unknown>): DirectoryAdvisor {
  if (
    typeof row.Id !== 'string' ||
    !advisorIdPattern.test(row.Id) ||
    typeof row.Name !== 'string' ||
    !row.Name.trim() ||
    typeof row.IsActive !== 'boolean' ||
    !(row.Phone === null || typeof row.Phone === 'string') ||
    !(row.MobilePhone === null || typeof row.MobilePhone === 'string')
  )
    throw unavailable();
  let email: string | null = null;
  try {
    if (typeof row.Email === 'string') email = advisorEmail(row.Email);
  } catch {
    /* Sin correo válido no se puede vincular. */
  }
  return {
    salesforceId: row.Id,
    name: row.Name,
    email,
    phone: row.Phone,
    mobile: row.MobilePhone,
    salesforceActive: row.IsActive,
  };
}

export class SalesforceAdvisorDirectory extends AdvisorDirectory {
  constructor(private readonly api: SalesforceTransport) {
    super();
  }

  private async load(conditions: string[], limit: number) {
    const query =
      fields +
      ' WHERE ' +
      [ownerFilter, ...conditions].join(' AND ') +
      ' WITH USER_MODE ORDER BY Id LIMIT ' +
      limit;
    const rows = await this.api.query(await this.api.authorize(), query);
    const advisors = rows.map(parseAdvisor);
    if (
      advisors.length > limit ||
      new Set(advisors.map((row) => row.salesforceId)).size !== advisors.length
    )
      throw unavailable();
    return advisors;
  }

  async search(q: string, after?: string) {
    const conditions: string[] = [];
    if (q.trim()) {
      const term = soqlSearch(q.trim());
      conditions.push('(Name LIKE ' + term + ' OR Email LIKE ' + term + ')');
    }
    if (after) conditions.push('Id > ' + soqlLiteral(after));
    const rows = await this.load(conditions, 51);
    const advisors = rows.slice(0, 50);
    return { advisors, nextAfter: rows.length > 50 ? advisors.at(-1)!.salesforceId : null };
  }

  async resolve(id: string) {
    const advisor = (await this.load(['Id = ' + soqlLiteral(id)], 1))[0];
    if (!advisor || advisor.salesforceId !== id) throw new NotFoundException('ADVISOR_NOT_FOUND');
    if (!advisor.email) throw new ConflictException('ADVISOR_EMAIL_CONFLICT');
    const matching = await this.load(['Email = ' + soqlLiteral(advisor.email)], 2);
    if (
      matching.length !== 1 ||
      matching[0]?.salesforceId !== id ||
      matching[0]?.email !== advisor.email
    )
      throw new ConflictException('ADVISOR_EMAIL_CONFLICT');
    return advisor;
  }
}

const fixtures: DirectoryAdvisor[] = [
  {
    salesforceId: '005000000000001AAA',
    name: 'Asesor Comercial',
    email: 'asesor@example.test',
    phone: null,
    mobile: '+593 999 000 001',
    salesforceActive: true,
  },
  {
    salesforceId: '005000000000002AAA',
    name: 'Segundo Asesor',
    email: 'segundo@example.test',
    phone: null,
    mobile: null,
    salesforceActive: true,
  },
];

export class MockAdvisorDirectory extends AdvisorDirectory {
  async search(q: string, after?: string) {
    const term = q.trim().toLowerCase();
    return {
      advisors: fixtures.filter(
        (row) =>
          (!after || row.salesforceId > after) &&
          [row.name, row.email].some((value) => value?.toLowerCase().includes(term)),
      ),
      nextAfter: null,
    };
  }
  async resolve(id: string) {
    const advisor = fixtures.find((row) => row.salesforceId === id);
    if (!advisor) throw new NotFoundException('ADVISOR_NOT_FOUND');
    return advisor;
  }
}
