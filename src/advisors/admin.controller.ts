import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  StreamableFile,
} from '@nestjs/common';
import {
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { Roles, AuthRequest } from '../sessions/http';
import { Advisors } from './advisors';
import { AdvisorDirectory, advisorIdPattern } from './directory';
import { advisorPhotoLimit, photoType } from './photo';

class Search {
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Matches(advisorIdPattern) after?: string;
}
class AdvisorParams {
  @Matches(advisorIdPattern) salesforceId!: string;
}
class PhotoParams {
  @IsUUID() id!: string;
}
class ProfileInput {
  @IsString() @Length(1, 160) name!: string;
  @IsOptional() @IsString() @MaxLength(80) phone?: string | null;
  @IsOptional() @IsString() @MaxLength(80) mobile?: string | null;
  @IsBoolean() active!: boolean;
}
class PhotoInput {
  @ValidateIf((_object, value) => value !== null)
  @IsString()
  @MaxLength(Math.ceil(advisorPhotoLimit / 3) * 4)
  base64!: string | null;
}

@Roles('admin')
@Controller('admin/advisors')
export class AdvisorAdminController {
  constructor(
    private readonly directory: AdvisorDirectory,
    private readonly advisors: Advisors,
  ) {}

  @Get()
  async list(@Query() query: Search) {
    const page = await this.directory.search(query.q ?? '', query.after);
    const emails = page.advisors.flatMap((row) => (row.email ? [row.email] : []));
    const local = await this.advisors.listForEmails(emails);
    return {
      ...page,
      advisors: page.advisors.map((row) => ({
        ...row,
        profile: local.find((profile) => profile.email === row.email) ?? null,
      })),
    };
  }

  @Post(':salesforceId/profile')
  @HttpCode(200)
  async initialize(@Param() params: AdvisorParams, @Req() req: AuthRequest) {
    if (Object.keys(req.body ?? {}).length) throw new BadRequestException();
    const advisor = await this.directory.resolve(params.salesforceId);
    if (!advisor.email) throw new BadRequestException('ADVISOR_EMAIL_CONFLICT');
    const profile = await this.advisors.ensure(
      {
        email: advisor.email,
        name: advisor.name,
        phone: advisor.phone,
        mobile: advisor.mobile,
        active: advisor.salesforceActive,
      },
      req.identity.user_id,
    );
    return { ...advisor, profile };
  }

  @Post(':salesforceId')
  @HttpCode(204)
  async save(@Param() params: AdvisorParams, @Body() input: ProfileInput, @Req() req: AuthRequest) {
    const advisor = await this.directory.resolve(params.salesforceId);
    if (!advisor.email) throw new BadRequestException('ADVISOR_EMAIL_CONFLICT');
    await this.advisors.save({ ...input, email: advisor.email }, req.identity.user_id);
  }

  @Post(':salesforceId/photo')
  @HttpCode(204)
  async photo(@Param() params: AdvisorParams, @Body() input: PhotoInput, @Req() req: AuthRequest) {
    const advisor = await this.directory.resolve(params.salesforceId);
    if (!advisor.email) throw new BadRequestException('ADVISOR_EMAIL_CONFLICT');
    let bytes: Buffer | null = null;
    if (input.base64 !== null) {
      try {
        bytes = Buffer.from(input.base64, 'base64');
        if (bytes.toString('base64') !== input.base64) throw Error();
        photoType(bytes);
      } catch {
        throw new BadRequestException('INVALID_PHOTO');
      }
    }
    await this.advisors.setPhoto(advisor.email, bytes, req.identity.user_id);
  }

  @Get('photo/:id')
  async readPhoto(@Param() params: PhotoParams) {
    const photo = await this.advisors.adminPhoto(params.id);
    return new StreamableFile(photo.bytes, {
      type: photo.type,
      disposition: 'inline',
      length: photo.bytes.length,
    });
  }
}
