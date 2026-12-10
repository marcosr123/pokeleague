import { ConflictException, Injectable } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUserDto } from './dto/create-user.dto';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateUserDto) {
    const email = dto.email.toLowerCase();

    if (await this.prisma.user.findUnique({ where: { email } })) {
      throw new ConflictException('Este e-mail já está cadastrado.');
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const name = dto.name.trim();
    const [firstName, ...lastNameParts] = name.split(/\s+/);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: { email, name, passwordHash },
          select: { id: true, name: true, email: true, platformRole: true },
        });
        const player = await tx.player.create({
          data: {
            userId: user.id,
            firstName,
            lastName: lastNameParts.join(' '),
            birthYear: Number(dto.birthDate.slice(0, 4)),
            playId: dto.pokemonPlayerId.trim(),
          },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            birthYear: true,
            playId: true,
          },
        });

        return { ...user, player };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') {
          const target = error.meta?.target;
          const targetFields = Array.isArray(target)
            ? target
            : typeof target === 'string'
              ? target.split(',')
              : [];

          const isEmailConflict = targetFields.some((field) =>
            field.toLowerCase().includes('email'),
          );
          if (isEmailConflict) {
            throw new ConflictException('Este e-mail já está cadastrado.');
          }

          const isPlayerIdConflict = targetFields.some((field) =>
            field.toLowerCase().includes('playid'),
          );
          if (isPlayerIdConflict) {
            throw new ConflictException(
              'Este ID de jogador já está cadastrado.',
            );
          }
        }
      }

      throw error;
    }
  }
}
