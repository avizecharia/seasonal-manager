import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { buildSecurityDataSourceOptions } from './database/data-source';
import { ALL_SECURITY_ENTITIES } from './entities/entities';
import { SecurityAuthController } from './auth.controller';
import { InternalController } from './internal.controller';
import { SecurityService } from './security.service';
import { MAILER, createMailer } from './mailer';

@Module({
  imports: [TypeOrmModule.forRoot(buildSecurityDataSourceOptions()), TypeOrmModule.forFeature(ALL_SECURITY_ENTITIES)],
  controllers: [SecurityAuthController, InternalController],
  providers: [SecurityService, { provide: MAILER, useFactory: () => createMailer() }],
})
export class AppModule {}
