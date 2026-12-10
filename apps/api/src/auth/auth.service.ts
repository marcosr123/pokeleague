import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUserDto } from '../users/dto/create-user.dto';
import { UsersService } from '../users/users.service';
import { AuthenticatedUser } from './interfaces/authenticated-user.interface';
import { LoginDto } from './dto/login.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly usersService: UsersService,
  ) {}

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
      select: {
        id: true,
        name: true,
        email: true,
        platformRole: true,
        passwordHash: true,
        player: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            birthYear: true,
            playId: true,
          },
        },
      },
    });

    if (!user || !(await bcrypt.compare(dto.password, user.passwordHash))) {
      throw new UnauthorizedException('E-mail ou senha inválidos.');
    }

    const { passwordHash, ...publicUser } = user;
    return this.createAuthResponse(publicUser);
  }

  async register(dto: CreateUserDto) {
    const user = await this.usersService.create(dto);
    return this.createAuthResponse(user);
  }

  private async createAuthResponse(user: AuthenticatedUser) {
    const accessToken = await this.jwtService.signAsync({ sub: user.id });
    return {
      accessToken,
      tokenType: 'Bearer',
      user,
    };
  }
}
