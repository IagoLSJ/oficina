import {
  PrismaClient,
  PlanCode,
  UserRole,
  PersonType,
  FuelType,
  ServiceOrderItemType,
} from '@prisma/client';
import { hash } from 'bcryptjs';

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const demoPassword = process.env.SEED_DEMO_PASSWORD;
  if (
    !demoPassword ||
    Buffer.byteLength(demoPassword, 'utf8') < 10 ||
    Buffer.byteLength(demoPassword, 'utf8') > 72
  ) {
    throw new Error(
      'Defina SEED_DEMO_PASSWORD com uma senha entre 10 e 72 bytes antes de executar o seed.',
    );
  }

  const plan = await prisma.plan.upsert({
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
  const tenant = await prisma.tenant.upsert({
    where: { slug: 'demo-oficina' },
    update: { businessType: 'HYBRID' },
    create: {
      name: 'Oficina Demonstração',
      slug: 'demo-oficina',
      businessType: 'HYBRID',
      planId: plan.id,
      serviceOrderSequence: 1,
    },
  });
  const passwordHash = await hash(demoPassword, 12);
  const user = await prisma.user.upsert({
    where: { tenantId_email: { tenantId: tenant.id, email: 'dono@oficina.local' } },
    update: { passwordHash, active: true, deletedAt: null },
    create: {
      tenantId: tenant.id,
      name: 'Dono da oficina',
      email: 'dono@oficina.local',
      passwordHash,
      role: UserRole.OWNER,
    },
  });
  await prisma.subscription.upsert({
    where: { tenantId: tenant.id },
    update: { planId: plan.id },
    create: { tenantId: tenant.id, planId: plan.id, status: 'ACTIVE' },
  });
  const customer = await prisma.customer.upsert({
    where: { tenantId_document: { tenantId: tenant.id, document: '12345678901' } },
    update: {},
    create: {
      tenantId: tenant.id,
      type: PersonType.INDIVIDUAL,
      name: 'João da Silva',
      document: '12345678901',
      phone: '88999990000',
      email: 'joao@example.local',
      contactConsent: false,
      createdBy: user.id,
    },
  });
  const vehicle = await prisma.vehicle.upsert({
    where: { tenantId_plate: { tenantId: tenant.id, plate: 'ABC1D23' } },
    update: {},
    create: {
      tenantId: tenant.id,
      customerId: customer.id,
      plate: 'ABC1D23',
      make: 'Fiat',
      model: 'Uno',
      modelYear: 2018,
      color: 'Prata',
      fuelType: FuelType.FLEX,
      currentKm: 82000,
    },
  });
  await prisma.vehicleOwnershipHistory.upsert({
    where: { id: '00000000-0000-4000-8000-000000000001' },
    update: {},
    create: {
      id: '00000000-0000-4000-8000-000000000001',
      tenantId: tenant.id,
      vehicleId: vehicle.id,
      customerId: customer.id,
    },
  });
  let service = await prisma.serviceCatalog.findFirst({
    where: { tenantId: tenant.id, name: 'Troca de óleo e filtro' },
  });
  service ??= await prisma.serviceCatalog.create({
    data: {
      tenantId: tenant.id,
      name: 'Troca de óleo e filtro',
      description: 'Mão de obra para troca de óleo e filtro do motor.',
      defaultPriceCents: 8500,
      estimatedMinutes: 45,
    },
  });
  const product = await prisma.product.upsert({
    where: { tenantId_code: { tenantId: tenant.id, code: 'OLEO-5W30' } },
    update: { barcode: '7891234567890' },
    create: {
      tenantId: tenant.id,
      code: 'OLEO-5W30',
      barcode: '7891234567890',
      description: 'Óleo sintético 5W30 1L',
      brand: 'Lubrax',
      unit: 'UN',
      costCents: 2800,
      salePriceCents: 4200,
      stockQuantity: 8,
      minimumStock: 2,
    },
  });
  await prisma.stockMovement.upsert({
    where: { id: '00000000-0000-4000-8000-000000000002' },
    update: {},
    create: {
      id: '00000000-0000-4000-8000-000000000002',
      tenantId: tenant.id,
      productId: product.id,
      type: 'PURCHASE',
      quantity: 8,
      note: 'Estoque inicial da demonstração.',
      createdBy: user.id,
    },
  });
  await prisma.serviceOrder.upsert({
    where: { tenantId_number: { tenantId: tenant.id, number: 1 } },
    update: {},
    create: {
      tenantId: tenant.id,
      number: 1,
      customerId: customer.id,
      vehicleId: vehicle.id,
      status: 'QUOTE',
      customerReport: 'Cliente relata ruído ao ligar o motor.',
      entryKm: 82000,
      subtotalCents: 8500,
      totalCents: 8500,
      createdBy: user.id,
      items: {
        create: {
          type: ServiceOrderItemType.SERVICE,
          description: service.name,
          quantity: 1,
          unitPriceCents: service.defaultPriceCents,
          totalCents: service.defaultPriceCents,
          service: { connect: { tenantId_id: { tenantId: tenant.id, id: service.id } } },
        },
      },
      statusHistory: { create: { toStatus: 'QUOTE', changedBy: user.id } },
    },
  });
  console.log('Seed pronto. Oficina: demo-oficina | usuário: dono@oficina.local');
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
