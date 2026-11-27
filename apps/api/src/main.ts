import { createApp } from './app';
import { loadEnvironment, resolveDataDirectory } from './environment';
async function main() {
  const env = loadEnvironment();
  Object.assign(process.env, env, { DATA_DIR: resolveDataDirectory(env) });
  const runtime = await createApp();
  await runtime.app.listen(Number(process.env.PORT ?? 4000), '0.0.0.0');
  console.log(
    `STYLIM API http://localhost:${process.env.PORT ?? 4000} · ${runtime.jobs.capabilities.providerLabel}`,
  );
  for (const signal of ['SIGINT', 'SIGTERM'])
    process.once(signal, () => {
      void runtime.close().then(() => process.exit(0));
    });
}
void main().catch((error) => {
  console.error(error);
  process.exit(1);
});
