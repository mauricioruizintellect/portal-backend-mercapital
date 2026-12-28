import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsString,
  Length,
  Matches,
  IsUUID,
} from 'class-validator';
import { idPattern, Money } from '../portfolio/portfolio';
export const requestTypes = [
  'Solicitar documentos de una inversión',
  'Solicitar certificado de inversiones',
  'Solicitar comprobantes de pago',
  'Solicitar comprobantes de retención',
  'Consulta de dividendos recibidos',
  'Otras solicitudes',
] as const;
const withoutInvestments = new Set<string>([requestTypes[1], requestTypes[4], requestTypes[5]]);
export const showInvestments = (type: string) => !withoutInvestments.has(type);
export class NewServiceRequest {
  @IsIn(requestTypes) requestType!: string;
  @IsString() @Length(0, 10000) detail!: string;
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(200)
  @Matches(idPattern, { each: true })
  orderIds!: string[];
}
export class SubmissionKey {
  @IsUUID('4') key!: string;
}
export interface RecentInvestment {
  orderId: string;
  code: string | null;
  issuer: string | null;
  securityType: string | null;
  amount: Money | null;
  registeredDate: string | null;
}
export interface RequestOptions {
  accountId: string;
  requestTypes: { value: string; showInvestments: boolean }[];
  recentInvestments: RecentInvestment[];
  sourceLimitReached: boolean;
}
export interface CaseSummary {
  caseNumber: string | null;
  subject: string | null;
  status: string | null;
  description: string | null;
}
export interface CaseSummaryLookup {
  [requestId: string]: CaseSummary | null;
}
export abstract class RequestSource {
  abstract options(account: string): Promise<RequestOptions>;
  abstract caseSummaries(requestIds: string[]): Promise<CaseSummaryLookup>;
  abstract create(
    account: string,
    user: string,
    key: string,
    body: NewServiceRequest,
  ): Promise<string>;
  abstract reconcile(
    account: string,
    user: string,
    key: string,
    body: NewServiceRequest,
  ): Promise<string | null>;
}
export const typeOptions = () =>
  requestTypes.map((value) => ({
    value,
    showInvestments: showInvestments(value),
  }));
