import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { PrismaModule } from '../../../libs/prisma/prisma.module';
import { HttpToRpcExceptionFilter } from '../../../libs/common/filters/http-to-rpc-exception.filter';
import { WalletController } from './wallet.controller';
import { WalletService } from './wallet.service';

@Module({
  imports: [PrismaModule],
  controllers: [WalletController],
  providers: [
    WalletService,
    {
      provide: APP_FILTER,
      useClass: HttpToRpcExceptionFilter,
    },
  ],
})
export class WalletServiceModule {}
