import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  AccountStatus,
  CashMovementType,
  PaymentMethod,
  PaymentStatus,
  Prisma,
  StockMovementType,
  UserRole,
} from '@prisma/client';
import { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { CreatePurchaseDto } from './dto/create-purchase.dto';
import { CreateSaleDto } from './dto/create-sale.dto';
import { CreateSupplierDto } from './dto/create-supplier.dto';

@Injectable()
export class RetailService {
  constructor(private readonly prisma: PrismaService) {}

  listSales(user: AuthenticatedUser) {
    return this.prisma.sale.findMany({
      where: { tenantId: user.tid },
      include: { customer: { select: { name: true } }, items: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async createSale(user: AuthenticatedUser, dto: CreateSaleDto) {
    if (!dto.items.length) throw new BadRequestException('Adicione pelo menos um produto à venda.');
    if (dto.method === PaymentMethod.INVOICE && !dto.customerId)
      throw new BadRequestException('Associe um cliente para vender fiado.');
    return this.prisma.$transaction(async (tx) => {
      if (dto.customerId) {
        const customer = await tx.customer.findFirst({
          where: { id: dto.customerId, tenantId: user.tid, deletedAt: null },
          select: { id: true },
        });
        if (!customer) throw new NotFoundException('Cliente não encontrado.');
      }
      const lines: {
        productId: string;
        description: string;
        quantity: Prisma.Decimal;
        unitPriceCents: number;
        totalCents: number;
      }[] = [];
      for (const item of dto.items) {
        const product = await tx.product.findFirst({
          where: { id: item.productId, tenantId: user.tid, deletedAt: null },
        });
        if (!product) throw new NotFoundException('Um dos produtos não foi encontrado.');
        const quantity = new Prisma.Decimal(item.quantity);
        if (new Prisma.Decimal(product.stockQuantity).lessThan(quantity))
          throw new BadRequestException(`Estoque insuficiente para ${product.description}.`);
        lines.push({
          productId: product.id,
          description: product.description,
          quantity,
          unitPriceCents: product.salePriceCents,
          totalCents: Math.round(product.salePriceCents * quantity.toNumber()),
        });
      }
      const totalCents = lines.reduce((sum, line) => sum + line.totalCents, 0);
      const onAccount = dto.method === PaymentMethod.INVOICE;
      const sale = await tx.sale.create({
        data: {
          tenantId: user.tid,
          customerId: dto.customerId,
          totalCents,
          amountPaidCents: onAccount ? 0 : totalCents,
          method: dto.method,
          createdBy: user.sub,
        },
      });
      for (const line of lines) {
        const reserved = await tx.product.updateMany({
          where: { id: line.productId, tenantId: user.tid, stockQuantity: { gte: line.quantity } },
          data: { stockQuantity: { decrement: line.quantity } },
        });
        if (reserved.count !== 1)
          throw new BadRequestException(`Estoque insuficiente para ${line.description}.`);
        await tx.saleItem.create({ data: { tenantId: user.tid, saleId: sale.id, ...line } });
        await tx.stockMovement.create({
          data: {
            tenantId: user.tid,
            productId: line.productId,
            type: StockMovementType.SALE,
            quantity: line.quantity,
            referenceId: sale.id,
            note: `Venda ${sale.id.slice(0, 8)}`,
            createdBy: user.sub,
          },
        });
      }
      if (onAccount && dto.customerId) {
        await tx.accountReceivable.create({
          data: {
            tenantId: user.tid,
            customerId: dto.customerId,
            description: `Venda ${sale.id.slice(0, 8)}`,
            amountCents: totalCents,
            dueAt: new Date(Date.now() + 30 * 86400000),
            status: AccountStatus.OPEN,
          },
        });
      } else {
        await tx.payment.create({
          data: {
            tenantId: user.tid,
            amountCents: totalCents,
            method: dto.method,
            status: PaymentStatus.PAID,
            paidAt: new Date(),
            createdBy: user.sub,
          },
        });
        if (dto.method === PaymentMethod.CASH) {
          const cash = await tx.cashRegister.findFirst({
            where: { tenantId: user.tid, closedAt: null },
            select: { id: true },
          });
          if (cash)
            await tx.cashMovement.create({
              data: {
                tenantId: user.tid,
                cashRegisterId: cash.id,
                type: CashMovementType.INFLOW,
                amountCents: totalCents,
                description: `Venda ${sale.id.slice(0, 8)}`,
                createdBy: user.sub,
              },
            });
        }
      }
      return tx.sale.findFirst({
        where: { id: sale.id, tenantId: user.tid },
        include: { customer: { select: { name: true } }, items: true },
      });
    });
  }

  listPurchases(user: AuthenticatedUser) {
    return this.prisma.purchase.findMany({
      where: { tenantId: user.tid },
      include: { supplier: { select: { name: true } }, items: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async createPurchase(user: AuthenticatedUser, dto: CreatePurchaseDto) {
    if (!dto.items.length)
      throw new BadRequestException('Adicione pelo menos um produto à compra.');
    return this.prisma.$transaction(async (tx) => {
      if (dto.supplierId) {
        const supplier = await tx.supplier.findFirst({
          where: { id: dto.supplierId, tenantId: user.tid, deletedAt: null },
          select: { id: true },
        });
        if (!supplier) throw new NotFoundException('Fornecedor não encontrado.');
      }
      const lines: {
        productId: string;
        description: string;
        quantity: Prisma.Decimal;
        unitCostCents: number;
        totalCents: number;
      }[] = [];
      for (const item of dto.items) {
        const product = await tx.product.findFirst({
          where: { id: item.productId, tenantId: user.tid, deletedAt: null },
        });
        if (!product) throw new NotFoundException('Um dos produtos não foi encontrado.');
        const quantity = new Prisma.Decimal(item.quantity);
        lines.push({
          productId: product.id,
          description: product.description,
          quantity,
          unitCostCents: item.unitCostCents,
          totalCents: Math.round(item.unitCostCents * quantity.toNumber()),
        });
      }
      const totalCents = lines.reduce((sum, line) => sum + line.totalCents, 0);
      const purchase = await tx.purchase.create({
        data: {
          tenantId: user.tid,
          supplierId: dto.supplierId,
          invoiceNumber: dto.invoiceNumber?.trim(),
          totalCents,
          createdBy: user.sub,
        },
      });
      for (const line of lines) {
        await tx.purchaseItem.create({
          data: { tenantId: user.tid, purchaseId: purchase.id, ...line },
        });
        await tx.product.update({
          where: { id: line.productId },
          data: { stockQuantity: { increment: line.quantity }, costCents: line.unitCostCents },
        });
        await tx.stockMovement.create({
          data: {
            tenantId: user.tid,
            productId: line.productId,
            type: StockMovementType.PURCHASE,
            quantity: line.quantity,
            unitCostCents: line.unitCostCents,
            referenceId: purchase.id,
            note: dto.invoiceNumber ? `Nota ${dto.invoiceNumber}` : 'Mercadoria recebida',
            createdBy: user.sub,
          },
        });
      }
      if (dto.dueAt)
        await tx.accountPayable.create({
          data: {
            tenantId: user.tid,
            supplierId: dto.supplierId,
            description: dto.invoiceNumber
              ? `Compra nota ${dto.invoiceNumber}`
              : `Compra ${purchase.id.slice(0, 8)}`,
            amountCents: totalCents,
            dueAt: new Date(dto.dueAt),
            status: AccountStatus.OPEN,
          },
        });
      return tx.purchase.findFirst({
        where: { id: purchase.id, tenantId: user.tid },
        include: { supplier: { select: { name: true } }, items: true },
      });
    });
  }

  listSuppliers(user: AuthenticatedUser) {
    return this.prisma.supplier.findMany({
      where: { tenantId: user.tid, deletedAt: null },
      orderBy: { name: 'asc' },
      take: 100,
    });
  }

  createSupplier(user: AuthenticatedUser, dto: CreateSupplierDto) {
    return this.prisma.supplier.create({
      data: {
        tenantId: user.tid,
        name: dto.name.trim(),
        phone: dto.phone?.trim() || null,
        email: dto.email?.trim().toLowerCase() || null,
        document: dto.document?.trim() || null,
      },
    });
  }
}
