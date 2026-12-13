import { Module } from '@nestjs/common';
import { UsersController } from './users.controller';
import { DataDeletionService } from './data-deletion.service';

@Module({
  controllers: [UsersController],
  providers: [DataDeletionService],
  exports: [DataDeletionService],
})
export class UsersModule {}

