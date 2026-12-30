import { Global, Module } from '@nestjs/common';
import { UniqueCodeService } from './unique-code.service';

@Global()
@Module({
  providers: [UniqueCodeService],
  exports: [UniqueCodeService],
})
export class CodesModule {}
