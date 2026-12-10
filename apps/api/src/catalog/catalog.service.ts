import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, StockMovementType } from '@prisma/client';
import { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { AdjustStockDto } from './dto/adjust-stock.dto';
import { CreateProductDto } from './dto/create-product.dto';
import { CreateServiceDto } from './dto/create-service.dto';
import { UpdateServiceDto } from './dto/update-service.dto';

@Injectable()
export class CatalogService {
  constructor(private readonly prisma: PrismaService) {}

  listServices(user: AuthenticatedUser) {
    return this.prisma.serviceCatalog.findMany({
      where: { tenantId: user.tid, active: true, deletedAt: null },
      orderBy: { name: 'asc' },
    });
  }

  createService(user: AuthenticatedUser, dto: CreateServiceDto) {
    return this.prisma.serviceCatalog.create({
      data: { ...dto, name: dto.name.trim(), tenantId: user.tid },
    });
  }

  async updateService(user: AuthenticatedUser, id: string, dto: UpdateServiceDto) {
    const exists = await this.prisma.serviceCatalog.findFirst({
      where: { id, tenantId: user.tid, deletedAt: null },
      select: { id: true },
    });
    if (!exists) throw new NotFoundException('Serviço não encontrado.');
    return this.prisma.serviceCatalog.update({
      where: { id },
      data: { ...dto, ...(dto.name ? { name: dto.name.trim() } : {}) },
    });
  }

  listProducts(user: AuthenticatedUser, search?: string) {
    const normalizedSearch = search?.trim();
    return this.prisma.product.findMany({
      where: {
        tenantId: user.tid,
        deletedAt: null,
        ...(normalizedSearch
          ? {
              OR: [
                { description: { contains: normalizedSearch, mode: 'insensitive' } },
                { code: { contains: normalizedSearch, mode: 'insensitive' } },
                { oemCode: { contains: normalizedSearch, mode: 'insensitive' } },
                { barcode: { contains: normalizedSearch } },
              ],
            }
          : {}),
      },
      orderBy: { description: 'asc' },
      take: 100,
    });
  }

  async createProduct(user: AuthenticatedUser, dto: CreateProductDto) {
    return this.prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          tenantId: user.tid,
          code: dto.code.trim(),
          barcode: dto.barcode?.trim() || null,
          oemCode: dto.oemCode?.trim() || null,
          description: dto.description.trim(),
          brand: dto.brand?.trim() || null,
          unit: dto.unit?.trim() || 'UN',
          costCents: dto.costCents,
          salePriceCents: dto.salePriceCents,
          minimumStock: dto.minimumStock,
          shelfLocation: dto.shelfLocation?.trim() || null,
        },
      });
      if (dto.initialStock > 0) {
        await tx.product.update({
          where: { id: product.id },
          data: { stockQuantity: dto.initialStock },
        });
        await tx.stockMovement.create({
          data: {
            tenantId: user.tid,
            productId: product.id,
            type: StockMovementType.PURCHASE,
            quantity: dto.initialStock,
            note: 'Estoque inicial do cadastro.',
            createdBy: user.sub,
          },
        });
      }
      return tx.product.findUnique({ where: { id: product.id } });
    });
  }

  async adjustStock(user: AuthenticatedUser, id: string, dto: AdjustStockDto) {
    return this.prisma.$transaction(async (tx) => {
      const product = await tx.product.findFirst({
        where: { id, tenantId: user.tid, deletedAt: null },
      });
      if (!product) throw new NotFoundException('Produto não encontrado.');
      const current = new Prisma.Decimal(product.stockQuantity);
      const quantity = new Prisma.Decimal(dto.quantity);
      if (quantity.isZero() && dto.type !== StockMovementType.ADJUSTMENT) {
        throw new BadRequestException('Informe uma quantidade maior que zero.');
      }
      let next: Prisma.Decimal;
      let movement: Prisma.Decimal;
      if (dto.type === StockMovementType.ADJUSTMENT) {
        next = quantity;
        movement = quantity.minus(current);
      } else if (
        ([StockMovementType.PURCHASE, StockMovementType.RETURN] as StockMovementType[]).includes(
          dto.type,
        )
      ) {
        next = current.plus(quantity);
        movement = quantity;
      } else if (
        (
          [
            StockMovementType.LOSS,
            StockMovementType.ORDER_USE,
            StockMovementType.SALE,
          ] as StockMovementType[]
        ).includes(dto.type)
      ) {
        next = current.minus(quantity);
        movement = quantity;
        if (next.isNegative()) throw new BadRequestException('O estoque não pode ficar negativo.');
      } else {
        throw new BadRequestException(
          'Este tipo de movimentação não pode ser lançado manualmente.',
        );
      }
      await tx.product.update({ where: { id }, data: { stockQuantity: next } });
      await tx.stockMovement.create({
        data: {
          tenantId: user.tid,
          productId: id,
          type: dto.type,
          quantity: movement,
          note: dto.note?.trim(),
          createdBy: user.sub,
        },
      });
      await tx.auditLog.create({
        data: {
          tenantId: user.tid,
          userId: user.sub,
          action: 'STOCK_ADJUSTMENT',
          entity: 'Product',
          entityId: id,
          before: { stockQuantity: current.toString() },
          after: { stockQuantity: next.toString(), movement: dto.type },
        },
      });
      return tx.product.findUnique({ where: { id } });
    });
  }
}
