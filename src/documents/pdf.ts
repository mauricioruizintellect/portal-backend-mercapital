import { ServiceUnavailableException } from '@nestjs/common';
import { Readable } from 'node:stream';

export const maxPdfBytes = 8 * 1024 * 1024;

// Solo acepta la respuesta de un proveedor ya autorizado por cuenta y documento.
export async function statementPdf(response: Response): Promise<Readable> {
  const invalid = () => new ServiceUnavailableException('DOCUMENT_UNAVAILABLE');
  const length = response.headers.get('content-length');
  if (
    response.status !== 200 ||
    !response.body ||
    response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !==
      'application/pdf' ||
    (length !== null && (!/^\d+$/.test(length) || Number(length) > maxPdfBytes))
  ) {
    await response.body?.cancel();
    throw invalid();
  }
  const body = response.body;
  async function* chunks() {
    const reader = body.getReader();
    let bytes = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.length;
        if (bytes > maxPdfBytes) throw invalid();
        yield value;
      }
      if (bytes === 0) throw invalid();
    } finally {
      await reader.cancel();
      reader.releaseLock();
    }
  }
  return Readable.from(chunks(), { objectMode: false, highWaterMark: 64 * 1024 });
}
