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
  const reader = response.body.getReader();
  let first: ReadableStreamReadResult<Uint8Array>;
  try {
    first = await reader.read();
    if (first.done || first.value.length === 0 || first.value.length > maxPdfBytes) throw invalid();
  } catch {
    await reader.cancel().catch(() => undefined);
    throw invalid();
  }
  const initial = first.value;
  async function* chunks() {
    let bytes = initial.length;
    try {
      yield initial;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.length;
        if (bytes > maxPdfBytes) throw invalid();
        yield value;
      }
      if (length !== null && bytes !== Number(length)) throw invalid();
    } finally {
      await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
  }
  const stream = Readable.from(chunks(), { objectMode: false, highWaterMark: 64 * 1024 });
  // También liberar la lectura remota si el cliente abandona antes de consumir el primer chunk.
  stream.once('close', () => {
    void reader.cancel().catch(() => undefined);
  });
  return stream;
}
