import { AuthService } from './auth.service';
import { UnauthorizedException } from '@nestjs/common';
import { JwtStrategy } from './strategies/jwt.strategy';

describe('AuthService logout', () => {
  it('revokes the matching refresh session', async () => {
    const prisma = {
      refreshSession: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    } as any;
    const service = new AuthService(
      prisma,
      { signAsync: jest.fn() } as any,
      {} as any,
      {} as any,
    );

    await expect(service.logout('refresh-token')).resolves.toEqual({
      message: 'Sessão encerrada.',
    });
    expect(prisma.refreshSession.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ revokedAt: expect.any(Date) }),
      }),
    );
  });
});

describe('JWT account invalidation', () => {
  it('rejects access tokens for anonymized accounts', async () => {
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'deleted-user',
          deletedAt: new Date(),
        }),
      },
    };
    const strategy = new JwtStrategy(
      { getOrThrow: () => 'configured-test-secret' } as any,
      prisma as any,
    );

    await expect(
      strategy.validate({ sub: 'deleted-user' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects refresh tokens for anonymized accounts', async () => {
    const prisma = {
      refreshSession: {
        findUnique: jest.fn().mockResolvedValue({
          revokedAt: null,
          expiresAt: new Date(Date.now() + 60_000),
          user: {
            id: 'deleted-user',
            deletedAt: new Date(),
          },
        }),
      },
    };
    const service = new AuthService(
      prisma as any,
      {} as any,
      {} as any,
      {} as any,
    );

    await expect(service.refresh('refresh-token')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
