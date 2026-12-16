import { Readable } from 'node:stream';
import { missingStatement, StatementSource, Statements } from './statements';

export class MockStatements extends StatementSource {
  async download(account: string, document: string): Promise<Readable> {
    if (account !== 'DEMO-A' || document !== '069000000000001AAA') throw missingStatement();
    // PDF sintético de una página, generado solo para el proveedor de desarrollo.
    const objects = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> >>',
    ];
    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    objects.forEach((object, i) => {
      offsets.push(Buffer.byteLength(pdf));
      pdf += i + 1 + ' 0 obj\n' + object + '\nendobj\n';
    });
    const start = Buffer.byteLength(pdf);
    pdf += 'xref\n0 4\n0000000000 65535 f \n';
    pdf += offsets
      .slice(1)
      .map((offset) => String(offset).padStart(10, '0') + ' 00000 n \n')
      .join('');
    pdf += 'trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n' + start + '\n%%EOF\n';
    return Readable.from([Buffer.from(pdf)]);
  }
  async list(account: string): Promise<Statements> {
    return {
      accountId: account,
      cuts:
        account === 'DEMO-A'
          ? [
              {
                cutId: 'a01000000000001AAA',
                cutDate: '2026-06-15',
                files: [{ documentId: '069000000000001AAA', title: 'Estado de Cuenta de ejemplo' }],
              },
            ]
          : [],
    };
  }
}
