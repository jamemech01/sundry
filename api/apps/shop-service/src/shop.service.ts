import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../libs/prisma/prisma.service';

@Injectable()
export class ShopService {
  constructor(private readonly prisma: PrismaService) { }

  async create(
    userId: number,
    data: {
      name: string;
      lat: number;
      lng: number;
    },
  ) {
    return this.prisma.shop.create({
      data: {
        name: data.name,
        lat: data.lat,
        lng: data.lng,
        userId,
      },
    });
  }

  async findAll() {
    return this.prisma.shop.findMany({
      select: {
        id: true,
        name: true,
        lat: true,
        lng: true,
        _count: { select: { products: true } },
      },
    });
  }

  async findOne(id: number) {
    const shop = await this.prisma.shop.findUnique({
      where: { id },
      include: {
        products: true,
      },
    });

    if (!shop) {
      throw new NotFoundException('Shop not found');
    }

    return shop;
  }

  async update(
    id: number,
    userId: number,
    data: {
      name?: string;
      lat?: number;
      lng?: number;
    },
  ) {
    const shop = await this.prisma.shop.findUnique({
      where: { id },
    });

    if (!shop) {
      throw new NotFoundException('Shop not found');
    }

    if (shop.userId !== userId) {
      throw new ForbiddenException('You do not own this shop');
    }

    return this.prisma.shop.update({
      where: { id },
      data,
    });
  }

  async remove(id: number, userId: number) {
    const shop = await this.prisma.shop.findUnique({
      where: { id },
    });

    if (!shop) {
      throw new NotFoundException('Shop not found');
    }

    if (shop.userId !== userId) {
      throw new ForbiddenException('You do not own this shop');
    }

    const openOrders = await this.prisma.order.count({
      where: { shopId: id, status: { in: ['pending', 'accepted', 'delivered'] } },
    });

    if (openOrders > 0) {
      throw new BadRequestException('Cannot delete a shop with unfinished orders');
    }

    return this.prisma.shop.delete({
      where: { id },
    });
  }
}