import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PasswordResetCleanup } from './password-reset-cleanup.js';
import { PasswordResetEntity } from './password-reset.entity.js';
import { PasswordResetsService } from './password-resets.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([PasswordResetEntity])],
  providers: [PasswordResetsService, PasswordResetCleanup],
  exports: [PasswordResetsService],
})
export class PasswordResetsModule {}
