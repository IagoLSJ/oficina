import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CashMovementType, PaymentMethod, PaymentStatus } from '@prisma/client';
import { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { CashMovementDto } from './dto/cash-movement.dto';
import { CloseCashDto } from './dto/close-cash.dto';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { OpenCashDto } from './dto/open-cash.dto';

export function calculateExpectedCashCents(
  movements: { type: CashMovementType; amountCents: number }[],
): number {
  return movements.reduce((balance, movement) => {
    if (
      movement.type === CashMovementType.OPENING ||
      movement.type === CashMovementType.SUPPLY ||
      movement.type === CashMovementType.INFLOW
    ) {
      return balance + movement.amountCents;
    }
    if (
      movement.type === CashMovementType.WITHDRAWAL ||
      movement.type === CashMovementType.OUTFLOW
    ) {
      return balance - movement.amountCents;
    }
    return balance;
  }, 0);
}

@Injectable()
export class FinanceService {
  constructor(private readonly prisma: PrismaService) {}

  async currentCash(user: AuthenticatedUser) {
    return this.prisma.cashRegister.findFirst({
      where: { tenantId: user.tid, closedAt: null },
      include: { movements: { orderBy: { createdAt: 'asc' } } },
      orderBy: { openedAt: 'desc' },
    });
  }

  async openCash(user: AuthenticatedUser, dto: OpenCashDto) {
    return this.prisma
      .$transaction(async (tx) => {
        const open = await tx.cashRegister.findFirst({
          where: { tenantId: user.tid, closedAt: null },
          select: { id: true },
        });
        if (open) throw new ConflictException('Já existe um caixa aberto nesta oficina.');
        const register = await tx.cashRegister.create({
          data: { tenantId: user.tid, openedBy: user.sub, openingCents: dto.openingCents },
        });
        await tx.cashMovement.create({
          data: {
            tenantId: user.tid,
            cashRegisterId: register.id,
            type: CashMovementType.OPENING,
            amountCents: dto.openingCents,
            description: 'Abertura do caixa.',
            createdBy: user.sub,
          },
        });
        return register;
      })
      .catch((error: unknown) => {
        if (
          typeof error === 'object' &&
          error !== null &&
          'code' in error &&
          error.code === 'P2002'
        ) {
          throw new ConflictException('Já existe um caixa aberto nesta oficina.');
        }
        throw error;
      });
  }

  async moveCash(user: AuthenticatedUser, type: CashMovementType, dto: CashMovementDto) {
    if (type !== CashMovementType.SUPPLY && type !== CashMovementType.WITHDRAWAL) {
      throw new BadRequestException('Tipo de movimentação inválido.');
    }
    const register = await this.prisma.cashRegister.findFirst({
      where: { tenantId: user.tid, closedAt: null },
      select: { id: true },
    });
    if (!register)
      throw new BadRequestException('Abra o caixa antes de registrar uma movimentação.');
    return this.prisma.cashMovement.create({
      data: {
        tenantId: user.tid,
        cashRegisterId: register.id,
        type,
        amountCents: dto.amountCents,
        description: dto.description?.trim(),
        createdBy: user.sub,
      },
    });
  }

  async closeCash(user: AuthenticatedUser, dto: CloseCashDto) {
    return this.prisma.$transaction(async (tx) => {
      const register = await tx.cashRegister.findFirst({
        where: { tenantId: user.tid, closedAt: null },
        include: { movements: true },
      });
      if (!register) throw new NotFoundException('Não há caixa aberto para fechar.');
      const expectedCents = calculateExpectedCashCents(register.movements);
      const closed = await tx.cashRegister.updateMany({
        where: { id: register.id, tenantId: user.tid, closedAt: null },
        data: { closedAt: new Date(), closedBy: user.sub, closingCents: dto.closingCents },
      });
      if (closed.count !== 1) throw new ConflictException('Este caixa já foi fechado.');
      await tx.cashMovement.create({
        data: {
          tenantId: user.tid,
          cashRegisterId: register.id,
          type: CashMovementType.CLOSING,
          amountCents: dto.closingCents,
          description: `Fechamento. Diferença apurada: ${dto.closingCents - expectedCents} centavos.`,
          createdBy: user.sub,
        },
      });
      return {
        message: 'Caixa fechado.',
        expectedCents,
        countedCents: dto.closingCents,
        differenceCents: dto.closingCents - expectedCents,
      };
    });
  }

  async createPayment(user: AuthenticatedUser, serviceOrderId: string, dto: CreatePaymentDto) {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.serviceOrder.findFirst({
        where: { id: serviceOrderId, tenantId: user.tid, deletedAt: null },
        select: { id: true, number: true, totalCents: true, amountPaidCents: true },
      });
      if (!order) throw new NotFoundException('Ordem de serviço não encontrada.');
      const remaining = order.totalCents - order.amountPaidCents;
      if (dto.amountCents > remaining) {
        throw new BadRequestException(`O saldo desta OS é de ${remaining} centavos.`);
      }
      const reserved = await tx.serviceOrder.updateMany({
        where: {
          id: serviceOrderId,
          tenantId: user.tid,
          amountPaidCents: { lte: order.totalCents - dto.amountCents },
        },
        data: { amountPaidCents: { increment: dto.amountCents } },
      });
      if (reserved.count !== 1) {
        throw new ConflictException('O saldo da OS mudou. Atualize a tela e tente novamente.');
      }
      let cashRegisterId: string | undefined;
      if (dto.method === PaymentMethod.CASH) {
        const register = await tx.cashRegister.findFirst({
          where: { tenantId: user.tid, closedAt: null },
          select: { id: true },
        });
        if (!register)
          throw new BadRequestException('Abra o caixa antes de receber um pagamento em dinheiro.');
        cashRegisterId = register.id;
      }
      const payment = await tx.payment.create({
        data: {
          tenantId: user.tid,
          serviceOrderId,
          amountCents: dto.amountCents,
          method: dto.method,
          status: PaymentStatus.PAID,
          installments: dto.installments ?? 1,
          paidAt: new Date(),
          createdBy: user.sub,
        },
      });
      if (cashRegisterId) {
        await tx.cashMovement.create({
          data: {
            tenantId: user.tid,
            cashRegisterId,
            type: CashMovementType.INFLOW,
            amountCents: payment.amountCents,
            description: `Recebimento em dinheiro da OS #${order.number}.`,
            createdBy: user.sub,
          },
        });
      }
      await tx.auditLog.create({
        data: {
          tenantId: user.tid,
          userId: user.sub,
          action: 'CREATE',
          entity: 'Payment',
          entityId: payment.id,
          after: { serviceOrderId, amountCents: payment.amountCents, method: payment.method },
        },
      });
      return { payment, remainingCents: remaining - payment.amountCents };
    });
  }
}
