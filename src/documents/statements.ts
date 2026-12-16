import { Readable } from 'node:stream';
import { NotFoundException } from '@nestjs/common';
import { Matches } from 'class-validator';
import { accountPattern } from '../portfolio/portfolio';

export class StatementParams {
  @Matches(accountPattern) accountId!: string;
  @Matches(/^069[A-Za-z0-9]{12}(?:[A-Za-z0-9]{3})?$/) documentId!: string;
}
export interface StatementFile {
  documentId: string;
  title: string;
}
export interface StatementCut {
  cutId: string;
  cutDate: string;
  files: StatementFile[];
}
export interface Statements {
  accountId: string;
  cuts: StatementCut[];
}
export abstract class StatementSource {
  abstract list(account: string): Promise<Statements>;
  abstract download(account: string, document: string): Promise<Readable>;
}
export const missingStatement = () => new NotFoundException('STATEMENT_NOT_FOUND');
