
import type { Config } from 'jest';
import { config as loadEnv } from 'dotenv';

const env = loadEnv({
  path: '.env.test',
  override: true,
});

if (env.error) {
  throw env.error;
}

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error('DATABASE_URL is missing from .env.test');
}

const databaseName = new URL(databaseUrl).pathname.slice(1);

if (databaseName !== 'sundry_test') {
  throw new Error(
    `E2E tests must use sundry_test, not ${databaseName}`,
  );
}

process.env.JWT_SECRET = 'sundry-e2e-test-secret';

const config: Config = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: '.',
  testRegex: '.*\\.e2e-spec\\.ts$',
  transform: {
    '^.+\\.(t|j)s$': [
      'ts-jest',
      {
        tsconfig: {
          rootDir: '.',
        },
      },
    ],
  },
  moduleNameMapper: {
    '^(\\.{1,2}/.*)\\.js$': '$1',
  },
  testEnvironment: 'node',
  maxWorkers: 1,
  testTimeout: 30000,
};

export default config;
