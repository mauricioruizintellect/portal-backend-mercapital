import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { IsBoolean, IsEmail, IsOptional, IsString, Length } from 'class-validator';
import { Database, audit } from '../database';
import { advisorEmail } from './advisor';
import { photoType } from './photo';

export class AdvisorInput {
  @IsEmail() @Length(1, 254) email!: string;
  @IsString() @Length(1, 160) name!: string;
  @IsOptional() @IsString() @Length(0, 80) phone?: string | null;
  @IsOptional() @IsString() @Length(0, 80) mobile?: string | null;
  @IsBoolean() active = true;
}
interface AdvisorProfile {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  mobile: string | null;
  active: boolean;
  hasPhoto: boolean;
}

const profileColumns = 'id,email,name,phone,mobile,active,photo IS NOT NULL AS "hasPhoto"';

@Injectable()
export class Advisors {
  constructor(private readonly db: Database) {}
  async find(email: string) {
    const result = await this.db.pool.query(
      'SELECT name,email,phone,mobile,photo IS NOT NULL AS has_photo FROM advisors WHERE email=$1 AND active',
      [advisorEmail(email)],
    );
    return result.rows[0] as
      | {
          name: string;
          email: string;
          phone: string | null;
          mobile: string | null;
          has_photo: boolean;
        }
      | undefined;
  }
  async listForEmails(emails: string[]) {
    const result = await this.db.pool.query<AdvisorProfile>(
      `SELECT ${profileColumns} FROM advisors WHERE email=ANY($1::text[])`,
      [emails],
    );
    return result.rows;
  }
  async ensure(input: AdvisorInput, actor: string): Promise<AdvisorProfile> {
    const email = advisorEmail(input.email);
    const name = input.name.trim();
    if (!name) throw new BadRequestException('INVALID_ADVISOR_NAME');
    return this.db.transaction(async (client) => {
      const created = await client.query<AdvisorProfile>(
        `INSERT INTO advisors(email,name,phone,mobile,active) VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT(email) DO NOTHING RETURNING ${profileColumns}`,
        [email, name, input.phone?.trim() || null, input.mobile?.trim() || null, input.active],
      );
      if (created.rows[0]) {
        await audit(client, 'admin.advisor.created', actor);
        return created.rows[0];
      }
      const existing = await client.query<AdvisorProfile>(
        `SELECT ${profileColumns} FROM advisors WHERE email=$1`,
        [email],
      );
      if (!existing.rows[0]) throw new NotFoundException('ADVISOR_NOT_FOUND');
      return existing.rows[0];
    });
  }
  async adminPhoto(id: string) {
    const result = await this.db.pool.query<{ photo: Buffer; photo_type: string }>(
      'SELECT photo,photo_type FROM advisors WHERE id=$1 AND photo IS NOT NULL',
      [id],
    );
    const row = result.rows[0];
    if (!row) throw new NotFoundException('ADVISOR_PHOTO_NOT_FOUND');
    if (photoType(row.photo) !== row.photo_type) throw new Error('INVALID_STORED_PHOTO');
    return { bytes: row.photo, type: row.photo_type };
  }
  async photo(email: string) {
    const result = await this.db.pool.query(
      'SELECT photo,photo_type FROM advisors WHERE email=$1 AND active AND photo IS NOT NULL',
      [advisorEmail(email)],
    );
    const row = result.rows[0] as { photo: Buffer; photo_type: string } | undefined;
    if (!row) throw new NotFoundException('ADVISOR_PHOTO_NOT_FOUND');
    if (photoType(row.photo) !== row.photo_type) throw new Error('INVALID_STORED_PHOTO');
    return { bytes: row.photo, type: row.photo_type };
  }
  async save(input: AdvisorInput, actor: string | null = null) {
    const email = advisorEmail(input.email),
      name = input.name.trim();
    if (!name) throw new BadRequestException('INVALID_ADVISOR_NAME');
    await this.db.transaction(async (c) => {
      await c.query(
        `INSERT INTO advisors(email,name,phone,mobile,active) VALUES ($1,$2,$3,$4,$5)
        ON CONFLICT(email) DO UPDATE SET name=excluded.name,phone=excluded.phone,mobile=excluded.mobile,
          active=excluded.active,updated_at=now()`,
        [email, name, input.phone?.trim() || null, input.mobile?.trim() || null, input.active],
      );
      await audit(c, 'admin.advisor.save', actor);
    });
  }
  async setPhoto(email: string, bytes: Buffer | null, actor: string | null = null) {
    const type = bytes === null ? null : photoType(bytes);
    await this.db.transaction(async (c) => {
      const result = await c.query(
        'UPDATE advisors SET photo=$2,photo_type=$3,updated_at=now() WHERE email=$1',
        [advisorEmail(email), bytes, type],
      );
      if (!result.rowCount) throw new NotFoundException('ADVISOR_NOT_FOUND');
      await audit(
        c,
        bytes === null ? 'admin.advisor.photo_removed' : 'admin.advisor.photo_set',
        actor,
      );
    });
  }
  async deactivate(email: string) {
    await this.db.transaction(async (c) => {
      const result = await c.query(
        'UPDATE advisors SET active=false,updated_at=now() WHERE email=$1',
        [advisorEmail(email)],
      );
      if (!result.rowCount) throw new Error('ADVISOR_NOT_FOUND');
      await audit(c, 'admin.advisor.deactivate');
    });
  }
}
