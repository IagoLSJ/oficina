import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BusinessType, PlanCode, UserRole } from '@prisma/client';
import { compare, hash } from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedUser } from './auth.types';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { TokenService } from './token.service';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly config: ConfigService,
  ) {}

  async register(dto: RegisterDto) {
    const email = dto.email.trim().toLowerCase();
    const passwordHash = await hash(dto.password, 12);
    const tenantSlug = `${this.slugify(dto.businessName)}-${randomBytes(3).toString('hex')}`;

    const user = await this.prisma
      .$transaction(async (tx) => {
        const plan = await tx.plan.upsert({
          where: { code: PlanCode.FREE },
          update: {},
          create: {
            code: PlanCode.FREE,
            name: 'Grátis',
            maxUsers: 1,
            maxOrdersMonthly: 30,
            features: { customers: true, vehicles: true, serviceOrders: true },
          },
        });
        const tenant = await tx.tenant.create({
          data: {
            name: dto.businessName.trim(),
            slug: tenantSlug,
            planId: plan.id,
            businessType: dto.businessType ?? BusinessType.WORKSHOP,
          },
        });
        const createdUser = await tx.user.create({
          data: {
            tenantId: tenant.id,
            name: dto.name.trim(),
            email,
            passwordHash,
            role: UserRole.OWNER,
          },
        });
        await tx.subscription.create({
          data: {
            tenantId: tenant.id,
            planId: plan.id,
            status: 'TRIALING',
            trialEndsAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
          },
        });
        return {
          ...createdUser,
          tenantSlug,
          businessType: dto.businessType ?? BusinessType.WORKSHOP,
        };
      })
      .catch((error: unknown) => {
        if (this.isUniqueError(error))
          throw new ConflictException('Já existe uma conta com esses dados.');
        throw error;
      });

    return this.issueSession(user, user.tenantSlug, user.businessType);
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findFirst({
      where: {
        email: dto.email.trim().toLowerCase(),
        active: true,
        deletedAt: null,
        tenant: { slug: dto.tenantSlug.trim().toLowerCase(), deletedAt: null },
      },
      include: { tenant: { select: { slug: true, businessType: true } } },
    });
    const valid = user ? await compare(dto.password, user.passwordHash) : false;
    if (!user || !valid) throw new UnauthorizedException('E-mail, senha ou oficina inválidos.');
    return this.issueSession(user, user.tenant.slug, user.tenant.businessType);
  }

  async refresh(refreshToken: string) {
    let payload;
    try {
      payload = this.tokens.verifyRefreshToken(refreshToken);
    } catch {
      throw new UnauthorizedException('Sua sessão expirou. Entre novamente.');
    }
    const tokenHash = this.tokens.hash(refreshToken);
    const saved = await this.prisma.refreshToken.findFirst({
      where: {
        tenantId: payload.tid,
        userId: payload.sub,
        tokenHash,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      include: { user: true },
    });
    if (!saved || !saved.user.active || saved.user.deletedAt) {
      throw new UnauthorizedException('Sua sessão expirou. Entre novamente.');
    }
    const revoked = await this.prisma.refreshToken.updateMany({
      where: { id: saved.id, tenantId: payload.tid, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (revoked.count !== 1)
      throw new UnauthorizedException('Sua sessão já foi renovada. Entre novamente.');
    return this.issueSession(saved.user);
  }

  async logout(user: AuthenticatedUser, _refreshToken: string): Promise<{ message: string }> {
    await this.prisma.refreshToken.updateMany({
      where: { tenantId: user.tid, userId: user.sub, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { message: 'Sessão encerrada.' };
  }

  private async issueSession(
    user: { id: string; tenantId: string; role: UserRole; name: string; email: string },
    tenantSlug?: string,
    businessType?: BusinessType,
  ) {
    const authUser: AuthenticatedUser = {
      sub: user.id,
      tid: user.tenantId,
      role: user.role,
      type: 'access',
    };
    const pair = this.tokens.createPair(authUser);
    await this.prisma.refreshToken.create({
      data: {
        tenantId: user.tenantId,
        userId: user.id,
        tokenHash: this.tokens.hash(pair.refreshToken),
        expiresAt: pair.refreshExpiresAt,
      },
    });
    let resolvedSlug = tenantSlug;
    if (!resolvedSlug) {
      const tenant = await this.prisma.tenant.findUnique({
        where: { id: user.tenantId },
        select: { slug: true, businessType: true },
      });
      resolvedSlug = tenant?.slug;
      businessType = tenant?.businessType;
    }
    return {
      accessToken: pair.accessToken,
      refreshToken: pair.refreshToken,
      tokenType: 'Bearer',
      expiresIn: this.config.get('JWT_ACCESS_TTL', '15m'),
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
      tenantSlug: resolvedSlug,
      businessType: businessType ?? BusinessType.WORKSHOP,
    };
  }

  private slugify(value: string): string {
    const slug = value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60);
    return slug || `oficina-${randomBytes(3).toString('hex')}`;
  }

  private isUniqueError(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002';
  }
}
