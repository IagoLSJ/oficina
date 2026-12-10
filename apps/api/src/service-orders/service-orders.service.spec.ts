import { ServiceOrderStatus } from '@prisma/client';
import { SERVICE_ORDER_TRANSITIONS } from './service-orders.service';

describe('transições de ordem de serviço', () => {
  it('permite apenas avançar para estados definidos a partir do orçamento', () => {
    expect(SERVICE_ORDER_TRANSITIONS[ServiceOrderStatus.QUOTE]).toEqual([
      ServiceOrderStatus.WAITING_APPROVAL,
      ServiceOrderStatus.CANCELED,
    ]);
    expect(SERVICE_ORDER_TRANSITIONS[ServiceOrderStatus.QUOTE]).not.toContain(
      ServiceOrderStatus.DELIVERED,
    );
  });

  it('não permite sair de uma ordem entregue, cancelada ou reprovada', () => {
    expect(SERVICE_ORDER_TRANSITIONS[ServiceOrderStatus.DELIVERED]).toEqual([]);
    expect(SERVICE_ORDER_TRANSITIONS[ServiceOrderStatus.CANCELED]).toEqual([]);
    expect(SERVICE_ORDER_TRANSITIONS[ServiceOrderStatus.REJECTED]).toEqual([]);
  });
});
