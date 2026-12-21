import { buildApp } from './app';
import { Config } from './config';

async function main() {
  const app = await buildApp();
  app.enableShutdownHooks();
  const config = app.get(Config);
  await app.listen(config.port, config.listenHost);
}
void main().catch(() => {
  console.error('{"event":"startup.failed"}');
  process.exitCode = 1;
});
