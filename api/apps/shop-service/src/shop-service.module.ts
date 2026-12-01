import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { PrismaModule } from '../../../libs/prisma/prisma.module';
import { HttpToRpcExceptionFilter } from '../../../libs/common/filters/http-to-rpc-exception.filter';
import { ProductController } from './product.controller';
import { ProductService } from './product.service';
import { ShopController } from './shop.controller';
import { ShopService } from './shop.service';

@Module({
  imports: [PrismaModule],
  controllers: [ShopController, ProductController],
  providers: [
    ShopService,
    ProductService,
    {
      provide: APP_FILTER,
      useClass: HttpToRpcExceptionFilter,
    },
  ],
})
export class ShopServiceModule {}
