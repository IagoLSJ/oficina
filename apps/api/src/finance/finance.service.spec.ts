import { CashMovementType } from '@prisma/client';
import { calculateExpectedCashCents } from './finance.service';

describe('saldo esperado do caixa', () => {
  it('soma dinheiro recebido e subtrai retiradas sem contar o fechamento', () => {
    expect(
      calculateExpectedCashCents([
        { type: CashMovementType.OPENING, amountCents: 10000 },
        { type: CashMovementType.SUPPLY, amountCents: 2500 },
        { type: CashMovementType.INFLOW, amountCents: 4300 },
        { type: CashMovementType.WITHDRAWAL, amountCents: 1200 },
        { type: CashMovementType.OUTFLOW, amountCents: 600 },
        { type: CashMovementType.CLOSING, amountCents: 15000 },
      ]),
    ).toBe(15000);
  });
});
