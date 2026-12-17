import { Controller, Get, Query, Req } from '@nestjs/common';
import { IsOptional, Matches } from 'class-validator';
import { Database } from '../database';
import { AuthRequest, Roles } from '../sessions/http';
import { accountPattern } from '../portfolio/portfolio';

class AccountPage {
  @IsOptional() @Matches(accountPattern) after?: string;
}
@Roles('client')
@Controller('accounts')
export class AccountsController {
  constructor(private readonly db: Database) {}

  @Get()
  async list(@Req() req: AuthRequest, @Query() page: AccountPage) {
    const result = await this.db.pool.query<{ account_id: string }>(
      `
      SELECT account_id FROM account_links WHERE user_id=$1 AND active AND account_id>$2
      ORDER BY account_id LIMIT 51`,
      [req.identity.user_id, page.after ?? ''],
    );
    const accounts = result.rows.slice(0, 50).map((row) => row.account_id);
    return { accounts, nextAfter: result.rows.length > 50 ? accounts.at(-1) : null };
  }
}
