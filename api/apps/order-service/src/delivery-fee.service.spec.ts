
import {
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../../../libs/prisma/prisma.service';
import { DeliveryFeeService } from './delivery-fee.service';

describe('DeliveryFeeService', () => {
  const prisma = {
    shop: {
      findUnique: jest.fn(),
    },
  };

  const service = new DeliveryFeeService(
    prisma as unknown as PrismaService,
  );

  const fetchMock = jest.spyOn(globalThis, 'fetch');

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterAll(() => {
    fetchMock.mockRestore();
  });

  const mockRoute = (distance: number) => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        code: 'Ok',
        routes: [{ distance }],
      }),
    } as Response);
  };

  describe('previewDeliveryFee', () => {
    it('throws when the shop does not exist', async () => {
      prisma.shop.findUnique.mockResolvedValue(null);

      await expect(
        service.previewDeliveryFee({
          shopId: 1,
          deliveryLat: 13.8,
          deliveryLng: 100.6,
        }),
      ).rejects.toThrow(NotFoundException);

      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('calculates the fee using the shop coordinates', async () => {
      prisma.shop.findUnique.mockResolvedValue({
        lat: 13.7,
        lng: 100.5,
      });
      mockRoute(3500);

      const result = await service.previewDeliveryFee({
        shopId: 1,
        deliveryLat: 13.8,
        deliveryLng: 100.6,
      });

      expect(result.deliveryFee.toNumber()).toBe(25);
      expect(prisma.shop.findUnique).toHaveBeenCalledWith({
        where: { id: 1 },
      });
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('100.5,13.7;100.6,13.8'),
        expect.any(Object),
      );
    });
  });

  describe('calculate', () => {
    it.each([
      [0, 20],
      [3000, 20],
      [3001, 25],
      [4000, 25],
      [4001, 30],
      [6000, 35],
    ])(
      'returns fee %i for distance %i meters',
      async (distance, expectedFee) => {
        mockRoute(distance);

        const result = await service.calculate(
          13.7,
          100.5,
          13.8,
          100.6,
        );

        expect(result.toNumber()).toBe(expectedFee);
      },
    );

    it('throws when the route request fails', async () => {
      fetchMock.mockRejectedValue(new Error('Network error'));

      await expect(
        service.calculate(13.7, 100.5, 13.8, 100.6),
      ).rejects.toThrow(ServiceUnavailableException);
    });

    it('throws when the route service returns an unsuccessful response', async () => {
      fetchMock.mockResolvedValue({
        ok: false,
      } as Response);

      await expect(
        service.calculate(13.7, 100.5, 13.8, 100.6),
      ).rejects.toThrow(ServiceUnavailableException);
    });

    it('throws when the route response contains invalid JSON', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => {
          throw new Error('Invalid JSON');
        },
      } as unknown as Response);

      await expect(
        service.calculate(13.7, 100.5, 13.8, 100.6),
      ).rejects.toThrow(ServiceUnavailableException);
    });

    it.each([
      { code: 'NoRoute', routes: [] },
      { code: 'Ok', routes: [] },
      { code: 'Ok', routes: [{ distance: -1 }] },
      { code: 'Ok', routes: [{ distance: Number.NaN }] },
      { code: 'Ok', routes: [{ distance: Infinity }] },
      { code: 'Ok', routes: [{ distance: '3500' }] },
    ])('throws when the route data is invalid', async (route) => {
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => route,
      } as unknown as Response);

      await expect(
        service.calculate(13.7, 100.5, 13.8, 100.6),
      ).rejects.toThrow(ServiceUnavailableException);
    });
  });
});
