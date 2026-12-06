
import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { HttpToRpcExceptionFilter } from '../../../libs/common/filters/http-to-rpc-exception.filter';
import { PrismaModule } from '../../../libs/prisma/prisma.module';
import { DeliveryFeeService } from './delivery-fee.service';
import { OrderController } from './order.controller';
import { OrderService } from './order.service';

@Module({
  imports: [PrismaModule],
  controllers: [OrderController],
  providers: [
    OrderService,
    DeliveryFeeService,
    {
      provide: APP_FILTER,
      useClass: HttpToRpcExceptionFilter,
    },
  ],
})
export class OrderServiceModule { }
