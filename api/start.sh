
#!/bin/sh
set -e

export SHOP_SERVICE_HOST=127.0.0.1
export SHOP_SERVICE_PORT=3001
export ORDER_SERVICE_HOST=127.0.0.1
export ORDER_SERVICE_PORT=3002
export WALLET_SERVICE_HOST=127.0.0.1
export WALLET_SERVICE_PORT=3003

npx prisma migrate deploy

node dist/apps/shop-service/main.js &
node dist/apps/order-service/main.js &
node dist/apps/wallet-service/main.js &

node <<'NODE'
const net = require('node:net');

const targets = [
  { host: '127.0.0.1', port: 3001 },
  { host: '127.0.0.1', port: 3002 },
  { host: '127.0.0.1', port: 3003 },
];

const deadline = Date.now() + 30000;

function waitForPort({ host, port }) {
  return new Promise((resolve, reject) => {
    function check() {
      const socket = net.createConnection({ host, port });

      socket.setTimeout(1000);

      socket.once('connect', () => {
        socket.destroy();
        resolve();
      });

      function retry() {
        socket.destroy();

        if (Date.now() >= deadline) {
          reject(new Error(`Service ${port} is not ready`));
          return;
        }

        setTimeout(check, 200);
      }

      socket.once('error', retry);
      socket.once('timeout', retry);
    }

    check();
  });
}

Promise.all(targets.map(waitForPort))
  .then(() => console.log('All microservices are ready'))
  .catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
NODE

exec node dist/apps/gateway/main.js
