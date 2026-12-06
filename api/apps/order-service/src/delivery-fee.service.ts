import {
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '../../../libs/prisma/generated/client';
import { PrismaService } from '../../../libs/prisma/prisma.service';

const BASE_DELIVERY_FEE = 20;
const BASE_DELIVERY_DISTANCE_METERS = 3000;
const EXTRA_FEE_PER_KM = 5;
const OSRM_BASE_URL = 'https://router.project-osrm.org/route/v1/driving';
const OSRM_TIMEOUT_MS = 8000;

@Injectable()
export class DeliveryFeeService {
  constructor(private readonly prisma: PrismaService) { }

  async previewDeliveryFee(data: {
    shopId: number;
    deliveryLat: number;
    deliveryLng: number;
  }) {
    const shop = await this.prisma.shop.findUnique({
      where: { id: data.shopId },
    });

    if (!shop) {
      throw new NotFoundException('Shop not found');
    }

    const deliveryFee = await this.calculate(
      shop.lat,
      shop.lng,
      data.deliveryLat,
      data.deliveryLng,
    );

    return { deliveryFee };
  }

  async calculate(
    shopLat: number,
    shopLng: number,
    deliveryLat: number,
    deliveryLng: number,
  ): Promise<Prisma.Decimal> {
    const url =
      `${OSRM_BASE_URL}/` +
      `${shopLng},${shopLat};${deliveryLng},${deliveryLat}` +
      '?overview=false';

    let response: Response;

    try {
      response = await fetch(url, {
        signal: AbortSignal.timeout(OSRM_TIMEOUT_MS),
      });
    } catch {
      throw new ServiceUnavailableException(
        'Unable to calculate delivery fee. Please try again later.',
      );
    }

    if (!response.ok) {
      throw new ServiceUnavailableException(
        'Delivery route service is unavailable.',
      );
    }

    let result: {
      code?: string;
      routes?: { distance: number }[];
    };

    try {
      result = (await response.json()) as {
        code?: string;
        routes?: { distance: number }[];
      };
    } catch {
      throw new ServiceUnavailableException(
        'Invalid response from delivery route service.',
      );
    }

    const distanceMeters = result.routes?.[0]?.distance;

    if (
      result.code !== 'Ok' ||
      typeof distanceMeters !== 'number' ||
      !Number.isFinite(distanceMeters) ||
      distanceMeters < 0
    ) {
      throw new ServiceUnavailableException(
        'Unable to find a valid delivery route.',
      );
    }

    const extraKilometers = Math.ceil(
      Math.max(0, distanceMeters - BASE_DELIVERY_DISTANCE_METERS) / 1000,
    );

    const deliveryFeeAmount =
      BASE_DELIVERY_FEE + extraKilometers * EXTRA_FEE_PER_KM;

    return new Prisma.Decimal(deliveryFeeAmount);
  }
}
