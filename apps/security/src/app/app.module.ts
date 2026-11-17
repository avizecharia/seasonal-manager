import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { buildSecurityDataSourceOptions } from './database/data-source';
import { ALL_SECURITY_ENTITIES } from './entities/entities';
import { SecurityAuthController } from './auth.controller';
import { InternalController } from './internal.controller';
import { SecurityService } from './security.service';

@Module({
  imports: [TypeOrmModule.forRoot(buildSecurityDataSourceOptions()), TypeOrmModule.forFeature(ALL_SECURITY_ENTITIES)],
  controllers: [SecurityAuthController, InternalController],
  providers: [SecurityService],
})
export class AppModule {}
