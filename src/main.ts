import { buildApp } from './app';
import { Config } from './config';

async function main() {
  const app = await buildApp();
  app.enableShutdownHooks();
  await app.listen(app.get(Config).port, '127.0.0.1');
}
void main().catch(() => {
  console.error('{"event":"startup.failed"}');
  process.exitCode = 1;
});
