import 'reflect-metadata';

import {
  INestApplication,
  INestMicroservice,
  ValidationPipe,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  MicroserviceOptions,
  Transport,
} from '@nestjs/microservices';
import { json, urlencoded } from 'express';
import { PrismaService } from '../libs/prisma/prisma.service';

describe('Sundry API E2E', () => {
  let gateway: INestApplication | undefined;
  let shopService: INestMicroservice | undefined;
  let orderService: INestMicroservice | undefined;
  let walletService: INestMicroservice | undefined;
  let prisma: PrismaService | undefined;
  let baseUrl: string;

  const userIds: number[] = [];
  const shopIds: number[] = [];
  const productIds: number[] = [];
  const orderIds: number[] = [];

  const suffix = Date.now().toString();
  const sellerUsername = `es${suffix}`;
  const buyerUsername = `eb${suffix}`;
  const password = 'Password123';

  let sellerToken: string;
  let buyerToken: string;

  const originalFetch = global.fetch;

  async function request(
    path: string,
    options: {
      method?: string;
      body?: unknown;
      token?: string;
    } = {},
  ): Promise<Response> {
    const headers: Record<string, string> = {};

    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    if (options.token) {
      headers.Authorization = `Bearer ${options.token}`;
    }

    return global.fetch(`${baseUrl}${path}`, {
      method: options.method ?? 'GET',
      headers,
      ...(options.body !== undefined
        ? { body: JSON.stringify(options.body) }
        : {}),
    });
  }

  async function register(username: string) {
    return request('/auth/register', {
      method: 'POST',
      body: {
        username,
        password,
        confirmPassword: password,
      },
    });
  }

  async function login(username: string): Promise<string> {
    const response = await request('/auth/login', {
      method: 'POST',
      body: {
        username,
        password,
      },
    });

    expect(response.status).toBe(201);

    const body = await response.json();
    return body.accessToken;
  }

  beforeAll(async () => {
    const databaseUrl = process.env.DATABASE_URL;

    if (
      !databaseUrl ||
      new URL(databaseUrl).pathname.slice(1) !== 'sundry_test'
    ) {
      throw new Error('E2E tests must use sundry_test');
    }

    process.env.JWT_SECRET = 'sundry-e2e-test-secret';

    process.env.SHOP_SERVICE_HOST = '127.0.0.1';
    process.env.SHOP_SERVICE_PORT = '3101';

    process.env.ORDER_SERVICE_HOST = '127.0.0.1';
    process.env.ORDER_SERVICE_PORT = '3102';

    process.env.WALLET_SERVICE_HOST = '127.0.0.1';
    process.env.WALLET_SERVICE_PORT = '3103';

    const [
      { GatewayModule },
      { ShopServiceModule },
      { OrderServiceModule },
      { WalletServiceModule },
    ] = await Promise.all([
      import('../apps/gateway/src/gateway.module.js'),
      import('../apps/shop-service/src/shop-service.module.js'),
      import('../apps/order-service/src/order-service.module.js'),
      import('../apps/wallet-service/src/wallet-service.module.js'),
    ]);

    shopService =
      await NestFactory.createMicroservice<MicroserviceOptions>(
        ShopServiceModule,
        {
          transport: Transport.TCP,
          options: {
            host: '127.0.0.1',
            port: 3101,
          },
        },
      );

    await shopService.listen();

    orderService =
      await NestFactory.createMicroservice<MicroserviceOptions>(
        OrderServiceModule,
        {
          transport: Transport.TCP,
          options: {
            host: '127.0.0.1',
            port: 3102,
          },
        },
      );

    await orderService.listen();

    walletService =
      await NestFactory.createMicroservice<MicroserviceOptions>(
        WalletServiceModule,
        {
          transport: Transport.TCP,
          options: {
            host: '127.0.0.1',
            port: 3103,
          },
        },
      );

    await walletService.listen();

    gateway = await NestFactory.create(GatewayModule, {
      bodyParser: false,
    });

    gateway.use(json({ limit: '8mb' }));
    gateway.use(urlencoded({ extended: true, limit: '8mb' }));

    gateway.enableCors({
      origin: true,
      credentials: true,
    });

    gateway.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );

    await gateway.listen(0, '127.0.0.1');

    baseUrl = await gateway.getUrl();
    prisma = gateway.get(PrismaService);

    // Mock เฉพาะ OSRM ส่วน HTTP Request อื่นใช้ fetch จริง
    global.fetch = (async (input, init) => {
      const url =
        input instanceof Request
          ? input.url
          : input instanceof URL
            ? input.href
            : String(input);

      if (url.startsWith('https://router.project-osrm.org/')) {
        return new Response(
          JSON.stringify({
            code: 'Ok',
            routes: [
              {
                distance: 2000,
                duration: 100,
              },
            ],
          }),
          {
            status: 200,
            headers: {
              'Content-Type': 'application/json',
            },
          },
        );
      }

      return originalFetch(input, init);
    }) as typeof fetch;
  });

  afterAll(async () => {
    global.fetch = originalFetch;

    // ลบเฉพาะข้อมูลที่ E2E สร้าง
    if (prisma) {
      const wallets = await prisma.wallet.findMany({
        where: {
          userId: {
            in: userIds,
          },
        },
        select: {
          id: true,
        },
      });

      const walletIds = wallets.map((wallet) => wallet.id);

      await prisma.transaction.deleteMany({
        where: {
          OR: [
            { walletId: { in: walletIds } },
            { orderId: { in: orderIds } },
          ],
        },
      });

      await prisma.order.deleteMany({
        where: {
          id: { in: orderIds },
        },
      });

      await prisma.product.deleteMany({
        where: {
          id: { in: productIds },
        },
      });

      await prisma.shop.deleteMany({
        where: {
          id: { in: shopIds },
        },
      });

      await prisma.wallet.deleteMany({
        where: {
          id: { in: walletIds },
        },
      });

      await prisma.user.deleteMany({
        where: {
          id: { in: userIds },
        },
      });
    }

    await Promise.allSettled(
      [
        gateway?.close(),
        walletService?.close(),
        orderService?.close(),
        shopService?.close(),
      ].filter((item): item is Promise<void> => item !== undefined),
    );
  });

  it('registers users and validates authentication', async () => {
    const sellerResponse = await register(sellerUsername);

    expect(sellerResponse.status).toBe(201);

    const seller = await sellerResponse.json();

    expect(seller).toHaveProperty('id');
    expect(seller.username).toBe(sellerUsername);
    expect(seller).not.toHaveProperty('password');

    userIds.push(seller.id);

    const buyerResponse = await register(buyerUsername);

    expect(buyerResponse.status).toBe(201);

    const buyer = await buyerResponse.json();

    expect(buyer.username).toBe(buyerUsername);

    userIds.push(buyer.id);

    const duplicateResponse = await register(sellerUsername);
    expect(duplicateResponse.status).toBe(400);

    const mismatchResponse = await request('/auth/register', {
      method: 'POST',
      body: {
        username: `em${suffix}`,
        password,
        confirmPassword: 'Different123',
      },
    });

    expect(mismatchResponse.status).toBe(400);

    const invalidLogin = await request('/auth/login', {
      method: 'POST',
      body: {
        username: sellerUsername,
        password: 'WrongPassword123',
      },
    });

    expect(invalidLogin.status).toBe(401);

    const unauthorized = await request('/wallet');
    expect(unauthorized.status).toBe(401);

    const invalidToken = await request('/wallet', {
      token: 'invalid-token',
    });

    expect(invalidToken.status).toBe(401);
  });

  it('completes the shop, wallet and order lifecycle', async () => {
    sellerToken = await login(sellerUsername);
    buyerToken = await login(buyerUsername);

    // Seller creates shop
    const shopResponse = await request('/shops', {
      method: 'POST',
      token: sellerToken,
      body: {
        name: `E2E Shop ${suffix}`,
        lat: 13.7563,
        lng: 100.5018,
      },
    });

    expect(shopResponse.status).toBe(201);

    const shop = await shopResponse.json();
    shopIds.push(shop.id);

    // Buyer cannot modify another user's shop
    const forbiddenShopUpdate = await request(`/shops/${shop.id}`, {
      method: 'PATCH',
      token: buyerToken,
      body: {
        name: 'Unauthorized Shop',
      },
    });

    expect(forbiddenShopUpdate.status).toBe(403);

    // Seller creates product
    const productResponse = await request('/products', {
      method: 'POST',
      token: sellerToken,
      body: {
        shopId: shop.id,
        name: `E2E Product ${suffix}`,
        category: 'E2E',
        price: 100,
        stock: 10,
      },
    });

    expect(productResponse.status).toBe(201);

    const product = await productResponse.json();
    productIds.push(product.id);

    // Buyer cannot modify another seller's product
    const forbiddenProductUpdate = await request(
      `/products/${product.id}`,
      {
        method: 'PATCH',
        token: buyerToken,
        body: {
          price: 50,
        },
      },
    );

    expect(forbiddenProductUpdate.status).toBe(403);

    // Verify product listing
    const productListResponse = await request(
      `/products/shop/${shop.id}?page=1&limit=10`,
    );

    expect(productListResponse.status).toBe(200);

    const productList = await productListResponse.json();

    expect(productList.total).toBe(1);
    expect(productList.items[0].id).toBe(product.id);

    // Buyer tops up wallet
    const topupResponse = await request('/wallet/topup', {
      method: 'POST',
      token: buyerToken,
      body: {
        amount: 500,
      },
    });

    expect(topupResponse.status).toBe(201);

    const topup = await topupResponse.json();
    expect(Number(topup.balance)).toBe(500);

    // Seller wallet is initialized before order completion
    const sellerWalletResponse = await request('/wallet', {
      token: sellerToken,
    });

    expect(sellerWalletResponse.status).toBe(200);

    // Invalid wallet amount
    const invalidTopup = await request('/wallet/topup', {
      method: 'POST',
      token: buyerToken,
      body: {
        amount: 1_000_001,
      },
    });

    expect(invalidTopup.status).toBe(400);

    // Preview delivery fee
    const deliveryResponse = await request('/orders/delivery-fee', {
      method: 'POST',
      body: {
        shopId: shop.id,
        deliveryLat: 13.75,
        deliveryLng: 100.50,
      },
    });

    expect(deliveryResponse.status).toBe(201);

    const delivery = await deliveryResponse.json();
    expect(Number(delivery.deliveryFee)).toBe(20);

    // Buyer creates order
    const orderResponse = await request('/orders', {
      method: 'POST',
      token: buyerToken,
      body: {
        shopId: shop.id,
        items: [
          {
            productId: product.id,
            quantity: 2,
          },
        ],
        deliveryLat: 13.75,
        deliveryLng: 100.50,
      },
    });

    expect(orderResponse.status).toBe(201);

    const order = await orderResponse.json();
    orderIds.push(order.id);

    expect(Number(order.totalAmount)).toBe(220);
    expect(Number(order.deliveryFee)).toBe(20);
    expect(order.status).toBe('pending');
    expect(order.items).toHaveLength(1);

    // Buyer balance is deducted and product stock decreases
    const buyerWalletAfterOrder = await request('/wallet', {
      token: buyerToken,
    });

    const buyerWallet = await buyerWalletAfterOrder.json();
    expect(Number(buyerWallet.balance)).toBe(280);

    const productAfterOrderResponse = await request(
      `/products/${product.id}`,
    );

    const productAfterOrder = await productAfterOrderResponse.json();
    expect(productAfterOrder.stock).toBe(8);

    // Buyer cannot accept seller's order
    const forbiddenAccept = await request(
      `/orders/${order.id}/status`,
      {
        method: 'PATCH',
        token: buyerToken,
        body: {
          status: 'accepted',
        },
      },
    );

    expect(forbiddenAccept.status).toBe(403);

    // Seller accepts order
    const acceptResponse = await request(
      `/orders/${order.id}/status`,
      {
        method: 'PATCH',
        token: sellerToken,
        body: {
          status: 'accepted',
        },
      },
    );

    expect(acceptResponse.status).toBe(200);

    const acceptedOrder = await acceptResponse.json();
    expect(acceptedOrder.status).toBe('accepted');

    // Seller marks order as delivered
    const deliveredResponse = await request(
      `/orders/${order.id}/status`,
      {
        method: 'PATCH',
        token: sellerToken,
        body: {
          status: 'delivered',
        },
      },
    );

    expect(deliveredResponse.status).toBe(200);

    const deliveredOrder = await deliveredResponse.json();
    expect(deliveredOrder.status).toBe('delivered');

    // Seller cannot complete buyer's order
    const forbiddenComplete = await request(
      `/orders/${order.id}/status`,
      {
        method: 'PATCH',
        token: sellerToken,
        body: {
          status: 'completed',
        },
      },
    );

    expect(forbiddenComplete.status).toBe(403);

    // Buyer completes order
    const completeResponse = await request(
      `/orders/${order.id}/status`,
      {
        method: 'PATCH',
        token: buyerToken,
        body: {
          status: 'completed',
        },
      },
    );

    expect(completeResponse.status).toBe(200);

    const completedOrder = await completeResponse.json();
    expect(completedOrder.status).toBe('completed');

    // Verify buyer and seller balances
    const finalBuyerWalletResponse = await request('/wallet', {
      token: buyerToken,
    });

    const finalBuyerWallet = await finalBuyerWalletResponse.json();
    expect(Number(finalBuyerWallet.balance)).toBe(280);

    const finalSellerWalletResponse = await request('/wallet', {
      token: sellerToken,
    });

    const finalSellerWallet = await finalSellerWalletResponse.json();
    expect(Number(finalSellerWallet.balance)).toBe(220);

    // Verify transaction history
    const buyerTransactionsResponse = await request(
      '/wallet/transactions',
      {
        token: buyerToken,
      },
    );

    const buyerTransactions = await buyerTransactionsResponse.json();

    expect(
      buyerTransactions.some(
        (transaction: { type: string; orderId: number | null }) =>
          transaction.type === 'topup' && transaction.orderId === null,
      ),
    ).toBe(true);

    expect(
      buyerTransactions.some(
        (transaction: { type: string; orderId: number | null }) =>
          transaction.type === 'sale' && transaction.orderId === order.id,
      ),
    ).toBe(true);

    const sellerTransactionsResponse = await request(
      '/wallet/transactions',
      {
        token: sellerToken,
      },
    );

    const sellerTransactions = await sellerTransactionsResponse.json();

    expect(
      sellerTransactions.some(
        (transaction: { type: string; orderId: number | null }) =>
          transaction.type === 'sale' && transaction.orderId === order.id,
      ),
    ).toBe(true);

    // Verify order history
    const buyerOrdersResponse = await request('/orders', {
      token: buyerToken,
    });

    const buyerOrders = await buyerOrdersResponse.json();

    expect(
      buyerOrders.some(
        (item: { id: number }) => item.id === order.id,
      ),
    ).toBe(true);

    const orderDetailResponse = await request(`/orders/${order.id}`, {
      token: buyerToken,
    });

    expect(orderDetailResponse.status).toBe(200);

    const orderDetail = await orderDetailResponse.json();
    expect(orderDetail.id).toBe(order.id);
    expect(orderDetail.status).toBe('completed');
  });
});
