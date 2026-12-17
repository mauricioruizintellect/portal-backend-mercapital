import { Controller, Get, NotFoundException, Param, Req, StreamableFile } from '@nestjs/common';
import { Accounts } from '../authorization/accounts';
import { AccountParams } from '../portfolio/portfolio';
import { AuthRequest, Roles } from '../sessions/http';
import { AdvisorOwnerSource } from './advisor';
import { Advisors } from './advisors';

@Roles('client')
@Controller('accounts/:accountId/advisor')
export class AdvisorController {
  constructor(
    private readonly accounts: Accounts,
    private readonly owner: AdvisorOwnerSource,
    private readonly advisors: Advisors,
  ) {}
  @Get()
  async get(@Req() req: AuthRequest, @Param() params: AccountParams) {
    const accountId = await this.accounts.require(req.identity, params.accountId);
    const email = await this.owner.email(accountId);
    const local = email === null ? undefined : await this.advisors.find(email);
    if (!local) return { accountId, advisor: null };
    const digits = (local.mobile || local.phone)?.replace(/[^0-9]/g, '');
    return {
      accountId,
      advisor: {
        name: local.name,
        email: local.email,
        phone: local.phone,
        mobile: local.mobile,
        photoUrl: local.has_photo
          ? '/api/v1/accounts/' + encodeURIComponent(accountId) + '/advisor/photo'
          : null,
        whatsappUrl: digits ? 'https://wa.me/' + digits : null,
      },
    };
  }
  @Get('photo')
  async photo(@Req() req: AuthRequest, @Param() params: AccountParams) {
    const accountId = await this.accounts.require(req.identity, params.accountId);
    // Se resuelve el Owner de nuevo: un cambio de asignación no permite leer la foto del asesor anterior.
    const email = await this.owner.email(accountId);
    if (email === null) throw new NotFoundException('ADVISOR_PHOTO_NOT_FOUND');
    const photo = await this.advisors.photo(email);
    return new StreamableFile(photo.bytes, {
      type: photo.type,
      disposition: 'inline',
      length: photo.bytes.length,
    });
  }
}
