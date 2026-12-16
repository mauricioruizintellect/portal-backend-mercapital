import 'reflect-metadata';
import { readFile } from 'node:fs/promises';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app';
import { advisorEmail } from './advisor';
import { AdvisorInput, Advisors } from './advisors';
import { readPhoto } from './photo';

async function main() {
  const args = process.argv.slice(2),
    [action, value, path] = args;
  let input: AdvisorInput | undefined, bytes: Buffer | undefined;
  if (action === 'save' && value && args.length === 2) {
    const file = await readFile(value, 'utf8');
    if (Buffer.byteLength(file) > 16 * 1024) throw Error();
    const data: unknown = JSON.parse(file);
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error();
    if ('email' in data && typeof data.email === 'string') data.email = advisorEmail(data.email);
    input = plainToInstance(AdvisorInput, data);
    if (validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length) throw Error();
  } else if (action === 'photo' && value && path && args.length === 3) {
    advisorEmail(value);
    bytes = await readPhoto(path);
  } else if (['remove-photo', 'deactivate'].includes(action ?? '') && value && args.length === 2) {
    advisorEmail(value);
  } else throw Error();
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
    abortOnError: false,
  });
  try {
    const advisors = app.get(Advisors);
    if (input) await advisors.save(input);
    else if (action === 'photo') await advisors.setPhoto(value!, bytes!);
    else if (action === 'remove-photo') await advisors.setPhoto(value!, null);
    else await advisors.deactivate(value!);
    console.log('Operación de asesor completada.');
  } finally {
    await app.close();
  }
}
void main().catch(() => {
  console.error(
    'Operación de asesor fallida. Revisa argumentos, formato del archivo y configuración.',
  );
  process.exitCode = 1;
});
