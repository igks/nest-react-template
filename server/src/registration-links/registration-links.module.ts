import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RegistrationLinkCleanup } from './registration-link-cleanup.js';
import { RegistrationLinkEntity } from './registration-link.entity.js';
import { RegistrationLinksService } from './registration-links.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([RegistrationLinkEntity])],
  providers: [RegistrationLinksService, RegistrationLinkCleanup],
  exports: [RegistrationLinksService],
})
export class RegistrationLinksModule {}
