import 'reflect-metadata';
import {
  ArgumentsHost,
  Catch,
  NotFoundException,
  Controller,
  ExceptionFilter,
  Get,
  HttpException,
  Module,
  ValidationPipe,
} from '@nestjs/common';
import { APP_GUARD, NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { json, Request, Response, NextFunction } from 'express';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import helmet from 'helmet';
import { Config } from './config';
import { Database } from './database';
import { AuthController } from './auth/controller';
import { OtpLogin } from './auth/otp';
import { Passwords } from './auth/passwords';
import { Limits } from './auth/limits';
import { Mail, ConfiguredMail } from './mail/mail';
import { PostmarkApi } from './mail/postmark-api';
import { MailConnection } from './mail/connection';
import { ResendApi } from './mail/resend-api';
import { GoogleWorkspaceApi } from './mail/google-workspace-api';
import {
  PostmarkConfigurationController,
  ResendConfigurationController,
  GoogleWorkspaceConfigurationController,
  MailLogoController,
  BrandingLogoController,
} from './mail/configuration.controller';
import { Sessions } from './sessions/sessions';
import { AccessGuard, Public } from './sessions/http';
import { AccountsController } from './authorization/controller';
import { Accounts } from './authorization/accounts';
import { PortfolioController } from './portfolio/controller';
import { PortfolioSource } from './portfolio/portfolio';
import { MockPortfolio } from './salesforce/mock';
import { SalesforcePortfolio } from './salesforce/real';
import { SalesforceTransport } from './salesforce/transport';
import { SalesforceConnection } from './salesforce/connection';
import { SalesforceConfigurationController } from './salesforce/configuration.controller';
import { StatementsController } from './documents/controller';
import { StatementSource } from './documents/statements';
import { MockStatements } from './documents/mock';
import { SalesforceStatements } from './documents/real';
import { TransactionsController } from './transactions/controller';
import { TransactionSource } from './transactions/transactions';
import { SalesforceTransactions } from './transactions/real';
import { MockTransactions } from './transactions/mock';
import { RequestsController } from './requests/controller';
import { RequestSource } from './requests/service-requests';
import { SalesforceRequests } from './requests/real';
import { MockRequests } from './requests/mock';
import { Submissions } from './requests/submissions';
import { AdvisorAdminController } from './advisors/admin.controller';
import {
  AdvisorDirectory,
  MockAdvisorDirectory,
  SalesforceAdvisorDirectory,
} from './advisors/directory';
import { AdvisorController } from './advisors/controller';
import { Advisors } from './advisors/advisors';
import { AdvisorOwnerSource } from './advisors/advisor';
import { SalesforceAdvisorOwner } from './advisors/real';
import { MockAdvisorOwner } from './advisors/mock';
import { ActivationController } from './activation/controller';
import {
  ActivationCatalog,
  ActivationSource,
  MockActivationSource,
  SalesforceActivationSource,
} from './activation/catalog';
import { ClientInvitations } from './activation/invitations';

@Controller('health')
class Health {
  constructor(private readonly db: Database) {}
  @Public()
  @Get()
  async check() {
    try {
      await this.db.pool.query('SELECT 1');
    } catch {
      throw new HttpException('UNAVAILABLE', 503);
    }
    return { status: 'ok' };
  }
}

@Controller()
class ApiContract {
  constructor(private readonly config: Config) {}
  @Public()
  @Get('openapi.json')
  async spec() {
    if (this.config.production) throw new NotFoundException();
    return JSON.parse(await readFile(join(__dirname, '../docs/openapi.json'), 'utf8'));
  }
}

@Module({
  controllers: [
    ActivationController,
    SalesforceConfigurationController,
    PostmarkConfigurationController,
    ResendConfigurationController,
    GoogleWorkspaceConfigurationController,
    MailLogoController,
    BrandingLogoController,
    AdvisorController,
    AdvisorAdminController,
    RequestsController,
    TransactionsController,
    StatementsController,
    AccountsController,
    ApiContract,
    Health,
    AuthController,
    PortfolioController,
  ],
  providers: [
    Config,
    Database,
    Limits,
    Sessions,
    OtpLogin,
    Passwords,
    Accounts,
    SalesforceTransport,
    SalesforceConnection,
    PostmarkApi,
    MailConnection,
    ResendApi,
    GoogleWorkspaceApi,
    Submissions,
    Advisors,
    {
      provide: AdvisorDirectory,
      inject: [Config, SalesforceTransport],
      useFactory: (c: Config, t: SalesforceTransport) =>
        c.salesforceAdmin === 'mock'
          ? new MockAdvisorDirectory()
          : new SalesforceAdvisorDirectory(t),
    },
    ActivationCatalog,
    ClientInvitations,
    {
      provide: ActivationSource,
      inject: [Config, SalesforceTransport],
      useFactory: (c: Config, t: SalesforceTransport) =>
        c.salesforceAdmin === 'mock'
          ? new MockActivationSource()
          : new SalesforceActivationSource(t),
    },
    {
      provide: Mail,
      inject: [Config, MailConnection, PostmarkApi, ResendApi, GoogleWorkspaceApi],
      useFactory: (
        c: Config,
        connection: MailConnection,
        postmark: PostmarkApi,
        resend: ResendApi,
        google: GoogleWorkspaceApi,
      ) => new ConfiguredMail(c, connection, postmark, resend, google),
    },
    {
      provide: PortfolioSource,
      inject: [Config, SalesforceTransport],
      useFactory: (c: Config, t: SalesforceTransport) =>
        c.salesforce === 'mock' ? new MockPortfolio() : new SalesforcePortfolio(t),
    },
    {
      provide: StatementSource,
      inject: [Config, SalesforceTransport],
      useFactory: (c: Config, t: SalesforceTransport) =>
        c.salesforce === 'mock' ? new MockStatements() : new SalesforceStatements(t),
    },
    {
      provide: TransactionSource,
      inject: [Config, SalesforceTransport],
      useFactory: (c: Config, t: SalesforceTransport) =>
        c.salesforce === 'mock' ? new MockTransactions() : new SalesforceTransactions(t),
    },
    {
      provide: RequestSource,
      inject: [Config, SalesforceTransport],
      useFactory: (c: Config, t: SalesforceTransport) =>
        c.salesforce === 'mock' ? new MockRequests() : new SalesforceRequests(t),
    },
    {
      provide: AdvisorOwnerSource,
      inject: [Config, SalesforceTransport],
      useFactory: (c: Config, t: SalesforceTransport) =>
        c.salesforce === 'mock' ? new MockAdvisorOwner() : new SalesforceAdvisorOwner(t),
    },
    { provide: APP_GUARD, useClass: AccessGuard },
  ],
})
export class AppModule {}

const codes: Record<number, string> = {
  400: 'INVALID_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  429: 'RATE_LIMIT',
  503: 'UNAVAILABLE',
};
const domainCodes = new Set([
  'ROLE_FORBIDDEN',
  'ACTIVATION_CONFLICT',
  'ACTIVATION_PREVIEW_CHANGED',
  'INVITATION_STATE_CONFLICT',
  'ROLE_CONFLICT',
  'ACCOUNT_ALREADY_LINKED',
  'ACCOUNT_LINK_INACTIVE',
  'ACCOUNT_NOT_LINKED',
  'ADVISOR_PHOTO_NOT_FOUND',
  'ADVISOR_NOT_FOUND',
  'ADVISOR_EMAIL_CONFLICT',
  'INVALID_PHOTO',
  'INVALID_ADVISOR_NAME',
  'STATEMENT_NOT_FOUND',
  'ORDER_NOT_FOUND',
  'DOCUMENT_UNAVAILABLE',
  'ORIGIN_DENIED',
  'JSON_REQUIRED',
  'ACCOUNT_FORBIDDEN',
  'PORTFOLIO_NO_DATA',
  'SALESFORCE_UNAVAILABLE',
  'SALESFORCE_CONFIG_UNAVAILABLE',
  'SALESFORCE_NOT_CONFIGURED',
  'SALESFORCE_INVALID_ORIGIN',
  'SALESFORCE_CONFIG_CHANGED',
  'SALESFORCE_ORIGIN_LOCKED',
  'MAIL_UNAVAILABLE',
  'MAIL_NOT_CONFIGURED',
  'MAIL_CONFIG_INVALID',
  'MAIL_CONFIG_CHANGED',
  'MAIL_CONFIG_UNAVAILABLE',
  'INVALID_MAIL_LOGO',
  'MAIL_LOGO_CHANGED',
  'RATE_LIMIT',
  'IDEMPOTENCY_CONFLICT',
  'SUBMISSION_PENDING',
  'SUBMISSION_UNCONFIRMED',
]);
@Catch()
class Errors implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    let status = 500;
    if (error instanceof HttpException) status = error.getStatus();
    else if (error instanceof Error && 'type' in error && error.type === 'entity.too.large')
      status = 413;
    const code =
      error instanceof HttpException && domainCodes.has(error.message)
        ? error.message
        : (codes[status] ?? 'INTERNAL_ERROR');
    res.status(status).json({ code, requestId: res.locals.requestId });
  }
}

export async function buildApp() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: false,
    abortOnError: false,
    bodyParser: false,
  });
  const config = app.get(Config);
  app.set('trust proxy', config.trustProxy);
  app.disable('x-powered-by');
  app.use((req: Request, res: Response, next: NextFunction) => {
    const requestId = randomUUID();
    res.locals.requestId = requestId;
    res.set({ 'X-Request-Id': requestId, 'Cache-Control': 'no-store' });
    const start = Date.now();
    // Serialización por lista permitida: jamás pasar Request, cabeceras, URL ni errores al logger.
    res.on('finish', () =>
      console.log(
        JSON.stringify({
          event: 'http',
          requestId,
          status: res.statusCode,
          durationMs: Date.now() - start,
        }),
      ),
    );
    next();
  });
  app.use(helmet());
  app.enableCors({
    origin: config.origins,
    credentials: true,
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type', 'Idempotency-Key'],
    exposedHeaders: ['X-Request-Id'],
  });
  const ordinaryJson = json({ limit: '16kb', strict: true });
  const logoJson = json({ limit: '700kb', strict: true });
  const photoJson = json({ limit: '3mb', strict: true });
  app.use((req: Request, res: Response, next: NextFunction) => {
    const isPhotoUpload =
      req.method === 'POST' &&
      /^\/api\/v1\/admin\/advisors\/005[A-Za-z0-9]{15}\/photo$/.test(req.path);
    if (req.method === 'POST' && req.path === '/api/v1/admin/mail/logo')
      return logoJson(req, res, next);
    return (isPhotoUpload ? photoJson : ordinaryJson)(req, res, next);
  });
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      forbidUnknownValues: true,
      transform: true,
      validationError: { target: false, value: false },
    }),
  );
  app.useGlobalFilters(new Errors());
  return app;
}
