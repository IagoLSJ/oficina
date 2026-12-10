import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedUser } from '../auth/auth.types';
import { CreateCustomerDto, UpdateCustomerDto } from './dto/customer.dto';
import { ListCustomersDto } from './dto/list-customers.dto';
import { CreateVehicleDto } from './dto/create-vehicle.dto';

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  async listCustomers(user: AuthenticatedUser, query: ListCustomersDto) {
    const search = query.search?.trim();
    const where: Prisma.CustomerWhereInput = {
      tenantId: user.tid,
      deletedAt: null,
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { document: { contains: search } },
              { phone: { contains: search } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.customer.findMany({
        where,
        orderBy: { name: 'asc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.customer.count({ where }),
    ]);
    return { items, page: query.page, limit: query.limit, total };
  }

  createCustomer(user: AuthenticatedUser, dto: CreateCustomerDto) {
    return this.prisma.customer.create({
      data: {
        ...dto,
        name: dto.name.trim(),
        document: dto.document?.replace(/\D/g, '') || null,
        phone: dto.phone?.trim() || null,
        email: dto.email?.trim().toLowerCase() || null,
        tenantId: user.tid,
        createdBy: user.sub,
      },
    });
  }

  async updateCustomer(user: AuthenticatedUser, id: string, dto: UpdateCustomerDto) {
    await this.requireCustomer(user.tid, id);
    return this.prisma.customer.update({
      where: { id },
      data: {
        ...dto,
        ...(dto.name === undefined ? {} : { name: dto.name.trim() }),
        ...(dto.document === undefined
          ? {}
          : { document: dto.document.replace(/\D/g, '') || null }),
        ...(dto.phone === undefined ? {} : { phone: dto.phone.trim() || null }),
        ...(dto.email === undefined ? {} : { email: dto.email.trim().toLowerCase() || null }),
      },
    });
  }

  async deleteCustomer(user: AuthenticatedUser, id: string) {
    await this.requireCustomer(user.tid, id);
    await this.prisma.$transaction(async (tx) => {
      await tx.customer.update({ where: { id }, data: { deletedAt: new Date() } });
      await tx.auditLog.create({
        data: {
          tenantId: user.tid,
          userId: user.sub,
          action: 'DELETE',
          entity: 'Customer',
          entityId: id,
        },
      });
    });
    return { message: 'Cliente removido.' };
  }

  async listVehicles(user: AuthenticatedUser, customerId?: string) {
    if (customerId) await this.requireCustomer(user.tid, customerId);
    return this.prisma.vehicle.findMany({
      where: {
        tenantId: user.tid,
        deletedAt: null,
        ...(customerId ? { customerId } : {}),
      },
      include: { customer: { select: { id: true, name: true, phone: true } } },
      orderBy: { plate: 'asc' },
      take: 100,
    });
  }

  async createVehicle(user: AuthenticatedUser, dto: CreateVehicleDto) {
    const plate = dto.plate.toUpperCase();
    return this.prisma.$transaction(async (tx) => {
      await this.requireCustomer(user.tid, dto.customerId);
      const vehicle = await tx.vehicle.create({
        data: { ...dto, plate, tenantId: user.tid },
      });
      await tx.vehicleOwnershipHistory.create({
        data: { tenantId: user.tid, vehicleId: vehicle.id, customerId: dto.customerId },
      });
      return vehicle;
    });
  }

  async changeVehicleOwner(user: AuthenticatedUser, vehicleId: string, customerId: string) {
    const [vehicle, customer] = await Promise.all([
      this.prisma.vehicle.findFirst({
        where: { id: vehicleId, tenantId: user.tid, deletedAt: null },
      }),
      this.requireCustomer(user.tid, customerId),
    ]);
    if (!vehicle) throw new NotFoundException('Veículo não encontrado.');
    return this.prisma.$transaction(async (tx) => {
      await tx.vehicleOwnershipHistory.updateMany({
        where: { tenantId: user.tid, vehicleId, endedAt: null },
        data: { endedAt: new Date() },
      });
      await tx.vehicle.update({ where: { id: vehicleId }, data: { customerId: customer.id } });
      return tx.vehicleOwnershipHistory.create({
        data: { tenantId: user.tid, vehicleId, customerId: customer.id },
      });
    });
  }

  private async requireCustomer(tenantId: string, id: string) {
    const customer = await this.prisma.customer.findFirst({
      where: { id, tenantId, deletedAt: null },
      select: { id: true },
    });
    if (!customer) throw new NotFoundException('Cliente não encontrado.');
    return customer;
  }
}
