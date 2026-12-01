import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { PrismaModule } from '../../../libs/prisma/prisma.module';
import { HttpToRpcExceptionFilter } from '../../../libs/common/filters/http-to-rpc-exception.filter';
import { OrderController } from './order.controller';
import { OrderService } from './order.service';

@Module({
  imports: [PrismaModule],
  controllers: [OrderController],
  providers: [
    OrderService,
    {
      provide: APP_FILTER,
      useClass: HttpToRpcExceptionFilter,
    },
  ],
})
export class OrderServiceModule {}
