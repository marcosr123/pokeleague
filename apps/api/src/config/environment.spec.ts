import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { validateEnvironment } from './environment';

describe('API environment validation', () => {
  const previousJwtSecret = process.env['JWT_SECRET'];
  const previousNodeEnv = process.env['NODE_ENV'];

  afterEach(() => {
    if (previousJwtSecret === undefined) {
      delete process.env['JWT_SECRET'];
    } else {
      process.env['JWT_SECRET'] = previousJwtSecret;
    }

    if (previousNodeEnv === undefined) {
      delete process.env['NODE_ENV'];
    } else {
      process.env['NODE_ENV'] = previousNodeEnv;
    }
  });

  it('prevents application configuration from loading without JWT_SECRET', async () => {
    delete process.env['JWT_SECRET'];
    process.env['NODE_ENV'] = 'test';

    await expect(
      Test.createTestingModule({
        imports: [
          ConfigModule.forRoot({
            ignoreEnvFile: true,
            validate: validateEnvironment,
          }),
        ],
      }).compile(),
    ).rejects.toThrow('JWT_SECRET must be configured');
  });

  it('rejects weak production secrets', () => {
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
        JWT_SECRET: 'change-this-secret-in-production',
      }),
    ).toThrow('at least 32 characters');
  });

  it('accepts a configured production secret', () => {
    const config = {
      NODE_ENV: 'production',
      JWT_SECRET: 'a-production-secret-with-at-least-32-characters',
      CORS_ORIGIN: 'https://pokeleague.example',
    };

    expect(validateEnvironment(config)).toBe(config);
  });

  it('requires explicit exact origins for production CORS', () => {
    const config = {
      NODE_ENV: 'production',
      JWT_SECRET: 'a-production-secret-with-at-least-32-characters',
    };

    expect(() => validateEnvironment(config)).toThrow(
      'CORS_ORIGIN must contain one or more exact HTTP(S) origins',
    );
    expect(() =>
      validateEnvironment({ ...config, CORS_ORIGIN: '*' }),
    ).toThrow('CORS_ORIGIN must contain one or more exact HTTP(S) origins');
    expect(() =>
      validateEnvironment({
        ...config,
        CORS_ORIGIN: 'https://pokeleague.example/path',
      }),
    ).toThrow('CORS_ORIGIN must contain one or more exact HTTP(S) origins');
  });
});
