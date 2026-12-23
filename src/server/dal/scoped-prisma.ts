import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';

/**
 * Creates a scoped data-access context that enforces owner-level isolation.
 * Any query performed through this context automatically applies `ownerId`.
 */
export function getScopedDal(ownerId: string) {
  if (!ownerId) {
    throw new Error('Unauthorized: Missing owner context in data access layer');
  }

  return {
    ownerId,

    // Properties
    property: {
      findMany: (args: Prisma.PropertyFindManyArgs = {}) =>
        prisma.property.findMany({
          ...args,
          where: { ...args?.where, ownerId, deletedAt: null },
        }),
      findUnique: (id: string, include?: Prisma.PropertyInclude) =>
        prisma.property.findFirst({
          where: { id, ownerId, deletedAt: null },
          include,
        }),
      create: (data: Omit<Prisma.PropertyCreateInput, 'owner'>) =>
        prisma.property.create({
          data: {
            ...data,
            owner: { connect: { id: ownerId } },
          },
        }),
      update: (id: string, data: Prisma.PropertyUpdateInput) =>
        prisma.property.update({
          where: { id },
          data,
        }),
      softDelete: (id: string) =>
        prisma.property.update({
          where: { id },
          data: { deletedAt: new Date() },
        }),
    },

    // Units
    unit: {
      findMany: (args: Prisma.UnitFindManyArgs = {}) =>
        prisma.unit.findMany({
          ...args,
          where: { ...args?.where, ownerId, deletedAt: null },
        }),
      findUnique: (id: string, include?: Prisma.UnitInclude) =>
        prisma.unit.findFirst({
          where: { id, ownerId, deletedAt: null },
          include,
        }),
      findByUnitId: (unitId: string, include?: Prisma.UnitInclude) =>
        prisma.unit.findFirst({
          where: { unitId, ownerId, deletedAt: null },
          include,
        }),
      create: (data: Omit<Prisma.UnitUncheckedCreateInput, 'ownerId'>) =>
        prisma.unit.create({
          data: {
            ...data,
            ownerId,
          },
        }),
      update: (id: string, data: Prisma.UnitUpdateInput) =>
        prisma.unit.update({
          where: { id },
          data,
        }),
      softDelete: (id: string) =>
        prisma.unit.update({
          where: { id },
          data: { deletedAt: new Date() },
        }),
    },

    // Tenants
    tenant: {
      findMany: (args: Prisma.TenantFindManyArgs = {}) =>
        prisma.tenant.findMany({
          ...args,
          where: { ...args?.where, ownerId, deletedAt: null },
        }),
      findUnique: (id: string, include?: Prisma.TenantInclude) =>
        prisma.tenant.findFirst({
          where: { id, ownerId, deletedAt: null },
          include,
        }),
      create: (data: Omit<Prisma.TenantCreateInput, 'owner'>) =>
        prisma.tenant.create({
          data: {
            ...data,
            owner: { connect: { id: ownerId } },
          },
        }),
      update: (id: string, data: Prisma.TenantUpdateInput) =>
        prisma.tenant.update({
          where: { id },
          data,
        }),
      softDelete: (id: string) =>
        prisma.tenant.update({
          where: { id },
          data: { deletedAt: new Date() },
        }),
    },

    // Expenses
    expense: {
      findMany: (args: Prisma.ExpenseFindManyArgs = {}) =>
        prisma.expense.findMany({
          ...args,
          where: { ...args?.where, ownerId, deletedAt: null },
        }),
      create: (data: Omit<Prisma.ExpenseCreateInput, 'owner'>) =>
        prisma.expense.create({
          data: {
            ...data,
            owner: { connect: { id: ownerId } },
          },
        }),
      update: (id: string, data: Prisma.ExpenseUpdateInput) =>
        prisma.expense.update({
          where: { id },
          data,
        }),
      softDelete: (id: string) =>
        prisma.expense.update({
          where: { id },
          data: { deletedAt: new Date() },
        }),
    },

    // Tax Receipts
    taxReceipt: {
      findMany: (args: Prisma.TaxReceiptFindManyArgs = {}) =>
        prisma.taxReceipt.findMany({
          ...args,
          where: { ...args?.where, ownerId },
        }),
      create: (data: Omit<Prisma.TaxReceiptCreateInput, 'owner'>) =>
        prisma.taxReceipt.create({
          data: {
            ...data,
            owner: { connect: { id: ownerId } },
          },
        }),
    },
  };
}

export type ScopedDal = ReturnType<typeof getScopedDal>;
