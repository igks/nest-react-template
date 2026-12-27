import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ReplacedTokenEntity } from './replaced-token.entity.js';
import { SessionCleanup } from './session-cleanup.js';
import { SessionEntity } from './session.entity.js';
import { SessionsService } from './sessions.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([SessionEntity, ReplacedTokenEntity])],
  providers: [SessionsService, SessionCleanup],
  exports: [SessionsService],
})
export class SessionsModule {}
