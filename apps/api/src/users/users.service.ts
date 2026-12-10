import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { hash } from 'bcryptjs';
import { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUserDto } from './dto/create-user.dto';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: AuthenticatedUser) {
    return this.prisma.user.findMany({
      where: { tenantId: user.tid, deletedAt: null },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        active: true,
        createdAt: true,
        employee: { select: { commissionRate: true, commissionFixedCents: true } },
      },
      orderBy: { name: 'asc' },
    });
  }

  async create(actor: AuthenticatedUser, dto: CreateUserDto) {
    if (actor.role === UserRole.ADMIN && dto.role === UserRole.ADMIN) {
      throw new ForbiddenException('Somente o dono pode cadastrar outro administrador.');
    }
    const subscription = await this.prisma.subscription.findUnique({
      where: { tenantId: actor.tid },
      include: { plan: { select: { maxUsers: true } } },
    });
    const currentUsers = await this.prisma.user.count({
      where: { tenantId: actor.tid, deletedAt: null },
    });
    const limit = subscription?.plan.maxUsers;
    if (limit !== null && limit !== undefined && currentUsers >= limit) {
      throw new ForbiddenException(
        `O plano atual permite ${limit} usuário(s). Atualize o plano para adicionar mais pessoas.`,
      );
    }

    const passwordHash = await hash(dto.password, 12);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: {
            tenantId: actor.tid,
            name: dto.name.trim(),
            email: dto.email.trim().toLowerCase(),
            passwordHash,
            role: dto.role,
          },
          select: { id: true, name: true, email: true, role: true, active: true, createdAt: true },
        });
        if (dto.role === UserRole.MECHANIC) {
          await tx.employee.create({
            data: {
              tenantId: actor.tid,
              userId: created.id,
              name: created.name,
              commissionRate: dto.commissionRate,
              commissionFixedCents: dto.commissionFixedCents,
            },
          });
        }
        return created;
      });
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Já existe um usuário com esse e-mail nesta oficina.');
      }
      throw error;
    }
  }
}
