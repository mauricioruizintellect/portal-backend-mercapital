import { SalesforceTransport, unavailable, Row } from '../salesforce/transport';
import { cutDate, id18 } from '../salesforce/real';
import { idPattern } from '../portfolio/portfolio';
import { Readable } from 'node:stream';
import { statementPdf, maxPdfBytes } from './pdf';
import { StatementSource, Statements } from './statements';

export class SalesforceStatements extends StatementSource {
  constructor(private readonly api: SalesforceTransport) {
    super();
  }
  async download(account: string, document: string): Promise<Readable> {
    if (!idPattern.test(account) || !/^069[A-Za-z0-9]{12}(?:[A-Za-z0-9]{3})?$/.test(document))
      throw unavailable();
    const bearer = await this.api.authorize();
    const metadata = await this.api.apexGet(bearer, '/mercapital/v1/estados-de-cuenta', {
      accountId: account,
      documentId: document,
    });
    if (
      metadata.accountId !== id18(account) ||
      metadata.documentId !== id18(document) ||
      typeof metadata.versionId !== 'string' ||
      !/^068[A-Za-z0-9]{15}$/.test(metadata.versionId) ||
      metadata.fileType !== 'PDF' ||
      typeof metadata.size !== 'string' ||
      !/^\d+$/.test(metadata.size) ||
      Number(metadata.size) < 1 ||
      Number(metadata.size) > maxPdfBytes
    )
      throw unavailable();
    return statementPdf(await this.api.pdf(bearer, metadata.versionId));
  }
  async list(account: string): Promise<Statements> {
    if (!idPattern.test(account)) throw unavailable();
    const bearer = await this.api.authorize();
    const data = await this.api.apexGet(bearer, '/mercapital/v1/estados-de-cuenta', {
      accountId: account,
    });
    if (data.accountId !== id18(account) || !Array.isArray(data.cortes) || data.cortes.length > 3)
      throw unavailable();
    const seen = new Set<string>();
    const cuts = data.cortes.map((row: Row) => {
      if (
        !row ||
        typeof row.id !== 'string' ||
        !idPattern.test(row.id) ||
        seen.has(row.id) ||
        !Array.isArray(row.archivos)
      )
        throw unavailable();
      seen.add(row.id);
      const documents = new Set<string>();
      return {
        cutId: row.id,
        cutDate: cutDate(row.fechaCorte),
        files: row.archivos.map((file: Row) => {
          if (
            !file ||
            typeof file.contentDocumentId !== 'string' ||
            !/^069[A-Za-z0-9]{15}$/.test(file.contentDocumentId) ||
            documents.has(file.contentDocumentId) ||
            typeof file.titulo !== 'string' ||
            file.extension !== 'pdf'
          )
            throw unavailable();
          documents.add(file.contentDocumentId);
          return { documentId: file.contentDocumentId, title: file.titulo };
        }),
      };
    });
    if (cuts.some((cut, i) => i > 0 && cuts[i - 1]!.cutDate < cut.cutDate)) throw unavailable();
    return { accountId: account, cuts };
  }
}
