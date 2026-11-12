
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { existsSync } from 'fs';
import { join } from 'path';
import { AppModule } from './app/app.module';
import { securityHeaders } from './app/Shared/Helpers/Security.helpers';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.getHttpAdapter().getInstance().disable('x-powered-by');
  app.use(securityHeaders);
  const globalPrefix = 'api';
  app.setGlobalPrefix(globalPrefix);
  const webDir = process.env.WEB_DIR || join(process.cwd(), 'dist/apps/client');
  if (existsSync(join(webDir, 'index.html'))) {
    app.useStaticAssets(webDir, { index: false });
    app.getHttpAdapter().getInstance().get(/^\/(?!api(\/|$)).*/, (_req: unknown, res: { sendFile(p: string): void }) =>
      res.sendFile(join(webDir, 'index.html'))
    );
  }
  const port = process.env.PORT || 3000;
  await app.listen(port);
  if (process.env.NX_READY_SIGNAL_SOCKET) {
    try {
      const load = new Function('s', 'return import(s)') as (s: string) => Promise<{ emitReadySignal(server: unknown): boolean }>;
      (await load('@nx/js/ready-signal')).emitReadySignal(app.getHttpServer());
    } catch {
    }
  }
  Logger.log(`🚀 Application is running on: http://localhost:${port}/${globalPrefix}`);
}

let cachedServer: ((req: unknown, res: unknown) => void) | undefined;
export default async function handler(req: unknown, res: unknown) {
  if (!cachedServer) {
    const app = await NestFactory.create<NestExpressApplication>(AppModule);
    app.getHttpAdapter().getInstance().disable('x-powered-by');
    app.use(securityHeaders);
    app.setGlobalPrefix('api');
    await app.init();
    cachedServer = app.getHttpAdapter().getInstance();
  }
  return cachedServer!(req, res);
}

if (!process.env.VERCEL) {
  bootstrap();
}
