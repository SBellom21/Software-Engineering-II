import { Module } from '@nestjs/common';
import { PropertiesStorageService } from './properties-storage.service';
import { PropertiesController } from './properties.controller';
import { PropertiesService } from './properties.service';

@Module({
  controllers: [PropertiesController],
  providers: [PropertiesService, PropertiesStorageService],
  exports: [PropertiesService],
})
export class PropertiesModule {}
