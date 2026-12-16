import { Injectable, NotFoundException } from '@nestjs/common';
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
  async save(input: AdvisorInput) {
    const email = advisorEmail(input.email),
      name = input.name.trim();
    if (!name) throw new Error('INVALID_ADVISOR_NAME');
    await this.db.transaction(async (c) => {
      await c.query(
        `INSERT INTO advisors(email,name,phone,mobile,active) VALUES ($1,$2,$3,$4,$5)
        ON CONFLICT(email) DO UPDATE SET name=excluded.name,phone=excluded.phone,mobile=excluded.mobile,
          active=excluded.active,updated_at=now()`,
        [email, name, input.phone?.trim() || null, input.mobile?.trim() || null, input.active],
      );
      await audit(c, 'admin.advisor.save');
    });
  }
  async setPhoto(email: string, bytes: Buffer | null) {
    const type = bytes === null ? null : photoType(bytes);
    await this.db.transaction(async (c) => {
      const result = await c.query(
        'UPDATE advisors SET photo=$2,photo_type=$3,updated_at=now() WHERE email=$1',
        [advisorEmail(email), bytes, type],
      );
      if (!result.rowCount) throw new Error('ADVISOR_NOT_FOUND');
      await audit(c, bytes === null ? 'admin.advisor.photo_removed' : 'admin.advisor.photo_set');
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
