import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const template = await readFile(new URL('../.env.example', import.meta.url), 'utf8');
const password = randomBytes(24).toString('hex');
const text = template
  .replaceAll('LOCAL_PASSWORD', password)
  .replace('GENERATE_32_RANDOM_BYTES_AS_HEX', randomBytes(32).toString('hex'))
  .replace('GENERATE_SF_CONFIG_KEY_AS_HEX', randomBytes(32).toString('hex'))
  .replace('GENERATE_MAIL_CONFIG_KEY_AS_HEX', randomBytes(32).toString('hex'));
try {
  await writeFile(new URL('../.env', import.meta.url), text, { mode: 0o600, flag: 'wx' });
  console.log('Configuración local creada.');
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  console.log('Ya existe .env.');
}
