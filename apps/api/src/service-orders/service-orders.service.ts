import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, ServiceOrderItemType, ServiceOrderStatus, UserRole } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { CreateServiceOrderDto, CreateServiceOrderItemDto } from './dto/create-service-order.dto';
import { ListServiceOrdersDto } from './dto/list-service-orders.dto';

export const SERVICE_ORDER_TRANSITIONS: Record<ServiceOrderStatus, ServiceOrderStatus[]> = {
  QUOTE: [ServiceOrderStatus.WAITING_APPROVAL, ServiceOrderStatus.CANCELED],
  WAITING_APPROVAL: [
    ServiceOrderStatus.APPROVED,
    ServiceOrderStatus.REJECTED,
    ServiceOrderStatus.CANCELED,
  ],
  APPROVED: [
    ServiceOrderStatus.WAITING_PART,
    ServiceOrderStatus.IN_SERVICE,
    ServiceOrderStatus.CANCELED,
  ],
  WAITING_PART: [ServiceOrderStatus.IN_SERVICE, ServiceOrderStatus.CANCELED],
  IN_SERVICE: [
    ServiceOrderStatus.WAITING_PART,
    ServiceOrderStatus.READY,
    ServiceOrderStatus.CANCELED,
  ],
  READY: [ServiceOrderStatus.IN_SERVICE, ServiceOrderStatus.DELIVERED, ServiceOrderStatus.CANCELED],
  DELIVERED: [],
  CANCELED: [],
  REJECTED: [],
};

const stockReservedStatuses = new Set<ServiceOrderStatus>([
  ServiceOrderStatus.APPROVED,
  ServiceOrderStatus.WAITING_PART,
  ServiceOrderStatus.IN_SERVICE,
  ServiceOrderStatus.READY,
  ServiceOrderStatus.DELIVERED,
]);

@Injectable()
export class ServiceOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async create(user: AuthenticatedUser, dto: CreateServiceOrderDto) {
    if (!dto.items.length)
      throw new BadRequestException('Adicione ao menos um serviço ou produto à OS.');
    return this.prisma.$transaction(async (tx) => {
      const [customer, vehicle] = await Promise.all([
        tx.customer.findFirst({
          where: { id: dto.customerId, tenantId: user.tid, deletedAt: null },
          select: { id: true },
        }),
        tx.vehicle.findFirst({
          where: {
            id: dto.vehicleId,
            tenantId: user.tid,
            customerId: dto.customerId,
            deletedAt: null,
          },
          select: { id: true },
        }),
      ]);
      if (!customer) throw new NotFoundException('Cliente não encontrado.');
      if (!vehicle) throw new BadRequestException('O veículo não pertence a este cliente.');

      const preparedItems = await Promise.all(
        dto.items.map((item) => this.prepareItem(tx, user, item)),
      );
      const totals = preparedItems.reduce(
        (acc, item) => ({
          subtotal: acc.subtotal + Math.round(item.unitPriceCents * Number(item.quantity ?? 1)),
          discount: acc.discount + (item.discountCents ?? 0),
          total: acc.total + item.totalCents,
        }),
        { subtotal: 0, discount: 0, total: 0 },
      );
      const tenant = await tx.tenant.update({
        where: { id: user.tid },
        data: { serviceOrderSequence: { increment: 1 } },
        select: { serviceOrderSequence: true },
      });
      if (dto.entryKm !== undefined) {
        await tx.vehicle.update({ where: { id: vehicle.id }, data: { currentKm: dto.entryKm } });
      }
      const order = await tx.serviceOrder.create({
        data: {
          number: tenant.serviceOrderSequence,
          tenant: { connect: { id: user.tid } },
          customer: { connect: { tenantId_id: { tenantId: user.tid, id: customer.id } } },
          vehicle: { connect: { tenantId_id: { tenantId: user.tid, id: vehicle.id } } },
          entryKm: dto.entryKm,
          customerReport: dto.customerReport?.trim(),
          estimatedDeliveryAt: dto.estimatedDeliveryAt
            ? new Date(dto.estimatedDeliveryAt)
            : undefined,
          subtotalCents: totals.subtotal,
          discountCents: totals.discount,
          totalCents: totals.total,
          createdBy: user.sub,
          items: { create: preparedItems },
          statusHistory: { create: { toStatus: ServiceOrderStatus.QUOTE, changedBy: user.sub } },
        },
        include: { items: true, statusHistory: true },
      });
      if (totals.discount > 0) {
        await tx.auditLog.create({
          data: {
            tenantId: user.tid,
            userId: user.sub,
            action: 'DISCOUNT',
            entity: 'ServiceOrder',
            entityId: order.id,
            after: { discountCents: totals.discount, totalCents: totals.total },
          },
        });
      }
      return order;
    });
  }

  async list(user: AuthenticatedUser, query: ListServiceOrdersDto) {
    const mechanicOnly = user.role === UserRole.MECHANIC;
    const where: Prisma.ServiceOrderWhereInput = {
      tenantId: user.tid,
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(mechanicOnly ? { assignedMechanic: { userId: user.sub } } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.serviceOrder.findMany({
        where,
        include: {
          customer: { select: { id: true, name: true, phone: true, contactConsent: true } },
          vehicle: { select: { id: true, plate: true, make: true, model: true } },
          assignedMechanic: { select: { id: true, name: true } },
        },
        orderBy: [{ createdAt: 'desc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.serviceOrder.count({ where }),
    ]);
    return { items, page: query.page, limit: query.limit, total };
  }

  async findOne(user: AuthenticatedUser, id: string) {
    const order = await this.prisma.serviceOrder.findFirst({
      where: {
        id,
        tenantId: user.tid,
        deletedAt: null,
        ...(user.role === UserRole.MECHANIC ? { assignedMechanic: { userId: user.sub } } : {}),
      },
      include: {
        customer: true,
        vehicle: true,
        items: { include: { service: true, product: true, mechanic: true } },
        statusHistory: { orderBy: { createdAt: 'asc' } },
        photos: { orderBy: { createdAt: 'asc' } },
        checklistAnswers: true,
      },
    });
    if (!order) throw new NotFoundException('Ordem de serviço não encontrada.');
    return order;
  }

  async changeStatus(
    user: AuthenticatedUser,
    id: string,
    nextStatus: ServiceOrderStatus,
    note?: string,
  ) {
    const mechanicStatuses: ServiceOrderStatus[] = [
      ServiceOrderStatus.IN_SERVICE,
      ServiceOrderStatus.WAITING_PART,
      ServiceOrderStatus.READY,
    ];
    if (user.role === UserRole.MECHANIC && !mechanicStatuses.includes(nextStatus)) {
      throw new BadRequestException(
        'Mecânicos podem atualizar a OS para Em serviço, Aguardando peça ou Pronta.',
      );
    }
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.serviceOrder.findFirst({
        where: {
          id,
          tenantId: user.tid,
          deletedAt: null,
          ...(user.role === UserRole.MECHANIC ? { assignedMechanic: { userId: user.sub } } : {}),
        },
        include: { items: { include: { service: true, mechanic: true } } },
      });
      if (!order) throw new NotFoundException('Ordem de serviço não encontrada.');
      if (!SERVICE_ORDER_TRANSITIONS[order.status].includes(nextStatus)) {
        throw new BadRequestException(
          `Não é possível mudar a OS de ${order.status} para ${nextStatus}.`,
        );
      }

      const updated = await tx.serviceOrder.updateMany({
        where: { id, tenantId: user.tid, status: order.status },
        data: {
          status: nextStatus,
          ...(nextStatus === ServiceOrderStatus.APPROVED ? { approvedAt: new Date() } : {}),
          ...(nextStatus === ServiceOrderStatus.IN_SERVICE ? { startedAt: new Date() } : {}),
          ...(nextStatus === ServiceOrderStatus.DELIVERED ? { deliveredAt: new Date() } : {}),
        },
      });
      if (updated.count !== 1)
        throw new ConflictException('A OS foi atualizada por outra pessoa. Atualize a tela.');

      if (nextStatus === ServiceOrderStatus.APPROVED)
        await this.decreaseStock(tx, user.tid, user.sub, order);
      if (nextStatus === ServiceOrderStatus.CANCELED && stockReservedStatuses.has(order.status)) {
        await this.restoreStock(tx, user, order);
      }
      if (nextStatus === ServiceOrderStatus.DELIVERED) {
        await this.createCommissions(tx, user.tid, id, order.items);
      }
      await tx.serviceOrderStatusHistory.create({
        data: {
          tenantId: user.tid,
          serviceOrderId: id,
          fromStatus: order.status,
          toStatus: nextStatus,
          changedBy: user.sub,
          note: note?.trim(),
        },
      });
      if (nextStatus === ServiceOrderStatus.CANCELED) {
        await tx.auditLog.create({
          data: {
            tenantId: user.tid,
            userId: user.sub,
            action: 'CANCEL',
            entity: 'ServiceOrder',
            entityId: id,
            before: { status: order.status },
            after: { status: nextStatus },
          },
        });
      }
      return tx.serviceOrder.findUnique({
        where: { id },
        include: { items: true, statusHistory: true },
      });
    });
  }

  async createApprovalLink(user: AuthenticatedUser, id: string) {
    const order = await this.prisma.serviceOrder.findFirst({
      where: { id, tenantId: user.tid, deletedAt: null },
      select: { id: true, status: true },
    });
    if (!order) throw new NotFoundException('Ordem de serviço não encontrada.');
    const approvalStates: ServiceOrderStatus[] = [
      ServiceOrderStatus.QUOTE,
      ServiceOrderStatus.WAITING_APPROVAL,
    ];
    if (!approvalStates.includes(order.status)) {
      throw new BadRequestException('Só é possível enviar orçamento aguardando aprovação.');
    }

    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await this.prisma.$transaction(async (tx) => {
      if (order.status === ServiceOrderStatus.QUOTE) {
        await tx.serviceOrder.updateMany({
          where: { id, tenantId: user.tid, status: ServiceOrderStatus.QUOTE },
          data: { status: ServiceOrderStatus.WAITING_APPROVAL },
        });
        await tx.serviceOrderStatusHistory.create({
          data: {
            tenantId: user.tid,
            serviceOrderId: id,
            fromStatus: ServiceOrderStatus.QUOTE,
            toStatus: ServiceOrderStatus.WAITING_APPROVAL,
            changedBy: user.sub,
          },
        });
      }
      await tx.approvalLink.upsert({
        where: { serviceOrderId: id },
        create: { tenantId: user.tid, serviceOrderId: id, tokenHash, expiresAt },
        update: {
          tokenHash,
          expiresAt,
          status: 'PENDING',
          respondedAt: null,
          responseNote: null,
          responseIp: null,
          userAgent: null,
        },
      });
    });
    const webUrl = this.config.get(
      'WEB_PUBLIC_URL',
      this.config.get('WEB_ORIGIN', 'http://localhost:5173'),
    );
    return { url: `${webUrl.replace(/\/$/, '')}/quote/${rawToken}`, expiresAt };
  }

  async getPublicQuote(rawToken: string) {
    const link = await this.prisma.approvalLink.findFirst({
      where: { tokenHash: createHash('sha256').update(rawToken).digest('hex') },
      include: {
        serviceOrder: {
          include: {
            tenant: { select: { name: true } },
            vehicle: { select: { plate: true, make: true, model: true } },
            items: {
              select: {
                id: true,
                type: true,
                description: true,
                quantity: true,
                unitPriceCents: true,
                discountCents: true,
                totalCents: true,
              },
            },
          },
        },
      },
    });
    if (!link || link.status !== 'PENDING' || link.expiresAt <= new Date()) {
      throw new NotFoundException('Este link de orçamento expirou ou já foi respondido.');
    }
    const order = link.serviceOrder;
    return {
      number: order.number,
      workshopName: order.tenant.name,
      vehicle: order.vehicle,
      items: order.items,
      subtotalCents: order.subtotalCents,
      discountCents: order.discountCents,
      totalCents: order.totalCents,
      expiresAt: link.expiresAt,
    };
  }

  async createTrackingLink(user: AuthenticatedUser, id: string) {
    const order = await this.prisma.serviceOrder.findFirst({
      where: { id, tenantId: user.tid, deletedAt: null },
      select: { id: true },
    });
    if (!order) throw new NotFoundException('Ordem de serviço não encontrada.');
    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    await this.prisma.publicTrackingLink.create({
      data: { tenantId: user.tid, serviceOrderId: id, tokenHash },
    });
    const webUrl = this.config.get(
      'WEB_PUBLIC_URL',
      this.config.get('WEB_ORIGIN', 'http://localhost:5173'),
    );
    return { url: `${webUrl.replace(/\/$/, '')}/track/${rawToken}` };
  }

  async createWhatsAppLink(user: AuthenticatedUser, id: string) {
    const order = await this.prisma.serviceOrder.findFirst({
      where: { id, tenantId: user.tid, deletedAt: null },
      include: {
        customer: { select: { name: true, phone: true, contactConsent: true } },
        vehicle: { select: { plate: true } },
      },
    });
    if (!order) throw new NotFoundException('Ordem de serviço não encontrada.');
    if (!order.customer.contactConsent) {
      throw new BadRequestException('O cliente ainda não autorizou receber mensagens da oficina.');
    }
    if (!order.customer.phone)
      throw new BadRequestException('Cadastre um telefone para este cliente.');
    const phone = order.customer.phone.replace(/\D/g, '');
    if (phone.length < 10 || phone.length > 13) {
      throw new BadRequestException('O telefone do cliente está inválido.');
    }
    const tracking = await this.createTrackingLink(user, id);
    const number = phone.startsWith('55') ? phone : `55${phone}`;
    const firstName = order.customer.name.trim().split(/\s+/)[0];
    const statusNames: Record<ServiceOrderStatus, string> = {
      QUOTE: 'orçamento criado',
      WAITING_APPROVAL: 'aguardando sua aprovação',
      APPROVED: 'orçamento aprovado',
      WAITING_PART: 'aguardando peça',
      IN_SERVICE: 'em serviço',
      READY: 'pronta para retirada',
      DELIVERED: 'entregue',
      CANCELED: 'cancelada',
      REJECTED: 'orçamento recusado',
    };
    const message = `Olá, ${firstName}! Atualização da oficina: a OS #${order.number} do veículo ${order.vehicle.plate} está ${statusNames[order.status]}. Acompanhe aqui: ${tracking.url}`;
    return { url: `https://wa.me/${number}?text=${encodeURIComponent(message)}` };
  }

  async getPublicTracking(rawToken: string) {
    const link = await this.prisma.publicTrackingLink.findFirst({
      where: {
        tokenHash: createHash('sha256').update(rawToken).digest('hex'),
        revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      include: {
        serviceOrder: {
          include: {
            tenant: { select: { name: true } },
            vehicle: { select: { plate: true, make: true, model: true } },
            statusHistory: {
              select: { fromStatus: true, toStatus: true, createdAt: true },
              orderBy: { createdAt: 'asc' },
            },
            photos: {
              select: { id: true, caption: true, createdAt: true },
              orderBy: { createdAt: 'asc' },
            },
          },
        },
      },
    });
    if (!link) throw new NotFoundException('Link de acompanhamento inválido ou expirado.');
    const order = link.serviceOrder;
    return {
      number: order.number,
      workshopName: order.tenant.name,
      status: order.status,
      vehicle: order.vehicle,
      totalCents: order.totalCents,
      estimatedDeliveryAt: order.estimatedDeliveryAt,
      timeline: order.statusHistory,
      photos: order.photos,
    };
  }

  async respondToPublicQuote(
    rawToken: string,
    approved: boolean,
    note: string | undefined,
    ip: string,
    userAgent: string,
  ) {
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    return this.prisma.$transaction(async (tx) => {
      const link = await tx.approvalLink.findFirst({
        where: { tokenHash, status: 'PENDING', expiresAt: { gt: new Date() } },
        include: { serviceOrder: { include: { items: true } } },
      });
      if (!link)
        throw new NotFoundException('Este link de orçamento expirou ou já foi respondido.');
      const tenantId = link.tenantId;
      const order = link.serviceOrder;
      if (order.status !== ServiceOrderStatus.WAITING_APPROVAL) {
        throw new ConflictException('A oficina já atualizou esta ordem de serviço.');
      }
      const status = approved ? ServiceOrderStatus.APPROVED : ServiceOrderStatus.REJECTED;
      await tx.approvalLink.update({
        where: { id: link.id },
        data: {
          status: approved ? 'APPROVED' : 'REJECTED',
          respondedAt: new Date(),
          responseNote: note?.trim(),
          responseIp: ip.slice(0, 64),
          userAgent: userAgent.slice(0, 500),
        },
      });
      const update = await tx.serviceOrder.updateMany({
        where: { id: order.id, tenantId, status: ServiceOrderStatus.WAITING_APPROVAL },
        data: { status, ...(approved ? { approvedAt: new Date() } : {}) },
      });
      if (update.count !== 1)
        throw new ConflictException('A oficina já atualizou esta ordem de serviço.');
      if (approved) await this.decreaseStock(tx, tenantId, null, order);
      await tx.serviceOrderStatusHistory.create({
        data: {
          tenantId,
          serviceOrderId: order.id,
          fromStatus: ServiceOrderStatus.WAITING_APPROVAL,
          toStatus: status,
          note: note?.trim() || 'Resposta enviada pelo cliente pelo link do orçamento.',
        },
      });
      return { message: approved ? 'Orçamento aprovado.' : 'Orçamento recusado.' };
    });
  }

  private async prepareItem(
    tx: Prisma.TransactionClient,
    user: AuthenticatedUser,
    item: CreateServiceOrderItemDto,
  ): Promise<Prisma.ServiceOrderItemCreateWithoutServiceOrderInput> {
    let description: string;
    let unitPriceCents: number;
    let serviceId: string | undefined;
    let productId: string | undefined;

    if (item.type === ServiceOrderItemType.SERVICE) {
      const service = await tx.serviceCatalog.findFirst({
        where: { id: item.serviceId, tenantId: user.tid, active: true, deletedAt: null },
      });
      if (!service) throw new NotFoundException('Serviço do catálogo não encontrado.');
      description = service.name;
      unitPriceCents = service.defaultPriceCents;
      serviceId = service.id;
    } else if (item.type === ServiceOrderItemType.PRODUCT) {
      const product = await tx.product.findFirst({
        where: { id: item.productId, tenantId: user.tid, deletedAt: null },
      });
      if (!product) throw new NotFoundException('Produto do estoque não encontrado.');
      description = product.description;
      unitPriceCents = product.salePriceCents;
      productId = product.id;
    } else {
      description = item.description!.trim();
      unitPriceCents = item.unitPriceCents!;
    }

    const gross = Math.round(unitPriceCents * item.quantity);
    const discountCents = item.discountCents ?? 0;
    if (discountCents > gross)
      throw new BadRequestException('O desconto não pode superar o valor do item.');
    if (item.mechanicId) {
      const mechanic = await tx.employee.findFirst({
        where: { id: item.mechanicId, tenantId: user.tid, active: true, deletedAt: null },
        select: { id: true },
      });
      if (!mechanic) throw new NotFoundException('Mecânico não encontrado.');
    }
    return {
      type: item.type,
      description,
      quantity: item.quantity,
      unitPriceCents,
      discountCents,
      totalCents: gross - discountCents,
      ...(serviceId
        ? { service: { connect: { tenantId_id: { tenantId: user.tid, id: serviceId } } } }
        : {}),
      ...(productId
        ? { product: { connect: { tenantId_id: { tenantId: user.tid, id: productId } } } }
        : {}),
      ...(item.mechanicId
        ? { mechanic: { connect: { tenantId_id: { tenantId: user.tid, id: item.mechanicId } } } }
        : {}),
    };
  }

  private async decreaseStock(
    tx: Prisma.TransactionClient,
    tenantId: string,
    userId: string | null,
    order: { id: string; items: { productId: string | null; quantity: Prisma.Decimal }[] },
  ) {
    for (const item of order.items) {
      if (!item.productId) continue;
      const moved = await tx.product.updateMany({
        where: { id: item.productId, tenantId, stockQuantity: { gte: item.quantity } },
        data: { stockQuantity: { decrement: item.quantity } },
      });
      if (moved.count !== 1)
        throw new BadRequestException('Estoque insuficiente para aprovar esta OS.');
      await tx.stockMovement.create({
        data: {
          tenantId,
          productId: item.productId,
          type: 'ORDER_USE',
          quantity: item.quantity,
          referenceId: order.id,
          note: 'Baixa pela aprovação da ordem de serviço.',
          createdBy: userId,
        },
      });
    }
  }

  private async restoreStock(
    tx: Prisma.TransactionClient,
    user: AuthenticatedUser,
    order: { id: string; items: { productId: string | null; quantity: Prisma.Decimal }[] },
  ) {
    for (const item of order.items) {
      if (!item.productId) continue;
      await tx.product.updateMany({
        where: { id: item.productId, tenantId: user.tid },
        data: { stockQuantity: { increment: item.quantity } },
      });
      await tx.stockMovement.create({
        data: {
          tenantId: user.tid,
          productId: item.productId,
          type: 'RETURN',
          quantity: item.quantity,
          referenceId: order.id,
          note: 'Estorno da baixa após cancelamento da ordem de serviço.',
          createdBy: user.sub,
        },
      });
    }
  }

  private async createCommissions(
    tx: Prisma.TransactionClient,
    tenantId: string,
    serviceOrderId: string,
    items: {
      type: ServiceOrderItemType;
      totalCents: number;
      mechanicId: string | null;
      mechanic: {
        commissionRate: Prisma.Decimal | null;
        commissionFixedCents: number | null;
      } | null;
      service: { commissionRate: Prisma.Decimal | null } | null;
    }[],
  ): Promise<void> {
    for (const item of items) {
      if (!item.mechanicId || !item.mechanic) continue;
      const rate = item.mechanic.commissionRate ?? item.service?.commissionRate ?? null;
      const amountCents =
        item.mechanic.commissionFixedCents ??
        (rate ? Math.round((item.totalCents * Number(rate)) / 100) : 0);
      if (amountCents <= 0) continue;
      await tx.commissionEntry.create({
        data: {
          tenantId,
          employeeId: item.mechanicId,
          serviceOrderId,
          amountCents,
          rate,
        },
      });
    }
  }
}
