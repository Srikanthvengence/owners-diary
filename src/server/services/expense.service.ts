import { prisma } from '@/lib/prisma';
import { PaidBy, ActionSource, Prisma } from '@prisma/client';
import { auditService } from './audit.service';
import { getCalendarYearDates, getCurrentFinancialYear, getFinancialYearDates, getISTParts } from '@/lib/date';

export interface CreateExpenseParams {
  ownerId: string;
  propertyId: string;
  unitId?: string | null;
  category: string;
  description: string;
  amountPaise: number;
  date: Date;
  paidBy?: PaidBy;
  notes?: string;
  enteredBy: string;
  source?: ActionSource;
}

export class ExpenseService {
  async createExpense(params: CreateExpenseParams) {
    const {
      ownerId,
      propertyId,
      unitId,
      category,
      description,
      amountPaise,
      date,
      paidBy = PaidBy.OWNER,
      notes,
      enteredBy,
      source,
    } = params;

    const cleanCategory = (category || '').trim();
    const cleanDescription = (description || '').trim();
    const parsedDate = new Date(date);

    if (!propertyId) throw new Error('Property is required');
    if (!cleanCategory) throw new Error('Expense category is required');
    if (!cleanDescription) throw new Error('Expense description is required');
    if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
      throw new Error('Expense amount must be a positive integer in paise');
    }
    if (isNaN(parsedDate.getTime())) throw new Error('Valid expense date is required');
    if (paidBy !== PaidBy.OWNER && paidBy !== PaidBy.TENANT) {
      throw new Error('Invalid paidBy value');
    }

    return prisma.$transaction(async (tx) => {
      // A1: Verify property (and unit if provided) ownership
      const property = await tx.property.findFirst({
        where: { id: propertyId, ownerId, deletedAt: null },
        select: { id: true },
      });
      if (!property) throw new Error('Not found');

      if (unitId) {
        const unit = await tx.unit.findFirst({
          where: { id: unitId, propertyId, ownerId, deletedAt: null },
          select: { id: true },
        });
        if (!unit) throw new Error('Not found');
      }

      // 1. Auto-save category to owner catalog (case-insensitive dedupe)
      const existingCat = await tx.expenseCategoryCatalog.findFirst({
        where: { ownerId, name: { equals: cleanCategory, mode: 'insensitive' } },
      });
      const canonicalCategory = existingCat ? existingCat.name : cleanCategory;
      if (!existingCat) {
        await tx.expenseCategoryCatalog.create({
          data: { ownerId, name: cleanCategory },
        });
      }

      // 2. Create Expense
      const expense = await tx.expense.create({
        data: {
          ownerId,
          propertyId,
          unitId: unitId || null,
          category: canonicalCategory,
          description: cleanDescription,
          amountPaise,
          date: parsedDate,
          paidBy,
          notes: notes?.trim() || null,
        },
      });

      // 3. Audit Log
      await auditService.log({
        userId: ownerId,
        source: source || ActionSource.WEB,
        action: 'CREATE_EXPENSE',
        entity: 'Expense',
        entityId: expense.id,
        after: {
          category: canonicalCategory,
          amountPaise,
          paidBy,
          propertyId,
          unitId: unitId || null,
          enteredBy,
        },
      });

      return expense;
    });
  }

  async getExpenseCategories(ownerId: string) {
    return prisma.expenseCategoryCatalog.findMany({
      where: { ownerId },
      orderBy: { name: 'asc' },
    });
  }

  /**
   * Fetches expenses and calculates running totals:
   * Total owner expenses (excludes tenant-paid), FY total, CY total, per-property, and per-unit.
   */
  async getExpensesWithTotals(
    ownerId: string,
    filter: {
      propertyId?: string;
      unitId?: string;
      period?: 'ALL' | 'FY' | 'CY';
      fy?: string;
      year?: number;
      paidBy?: PaidBy;
      category?: string;
      startDate?: Date;
      endDate?: Date;
    } = {}
  ) {
    const where: Prisma.ExpenseWhereInput = {
      ownerId,
      deletedAt: null,
    };

    if (filter.propertyId) where.propertyId = filter.propertyId;
    if (filter.unitId) where.unitId = filter.unitId;
    if (filter.paidBy) where.paidBy = filter.paidBy;
    if (filter.category) {
      where.category = { equals: filter.category.trim(), mode: 'insensitive' };
    }

    let rangeStart = filter.startDate;
    let rangeEnd = filter.endDate;
    if (filter.period === 'FY') {
      const fyRange = getFinancialYearDates(filter.fy || getCurrentFinancialYear());
      rangeStart = fyRange.start;
      rangeEnd = fyRange.end;
    } else if (filter.period === 'CY') {
      const cyYear = filter.year || getISTParts().year;
      const cyRange = getCalendarYearDates(cyYear);
      rangeStart = cyRange.start;
      rangeEnd = cyRange.end;
    }

    if (rangeStart || rangeEnd) {
      where.date = {};
      if (rangeStart) where.date.gte = rangeStart;
      if (rangeEnd) where.date.lte = rangeEnd;
    }

    const expenses = await prisma.expense.findMany({
      where,
      include: {
        property: true,
        unit: true,
      },
      orderBy: { date: 'desc' },
    });

    // Calculate running totals (excludes TENANT-paid from owner totals)
    let totalOwnerExpensePaise = 0;
    let totalTenantExpensePaise = 0;
    const propertyTotals: Record<string, number> = {};
    const unitTotals: Record<string, number> = {};

    for (const exp of expenses) {
      if (exp.paidBy === PaidBy.OWNER) {
        totalOwnerExpensePaise += exp.amountPaise;
        propertyTotals[exp.propertyId] = (propertyTotals[exp.propertyId] || 0) + exp.amountPaise;
        if (exp.unitId) {
          unitTotals[exp.unitId] = (unitTotals[exp.unitId] || 0) + exp.amountPaise;
        }
      } else {
        totalTenantExpensePaise += exp.amountPaise;
      }
    }

    // Also compute current FY & CY owner totals for summary cards
    const currentFy = getFinancialYearDates(getCurrentFinancialYear());
    const currentCy = getCalendarYearDates(getISTParts().year);
    const [fyAgg, cyAgg] = await Promise.all([
      prisma.expense.aggregate({
        where: {
          ownerId,
          deletedAt: null,
          paidBy: PaidBy.OWNER,
          date: { gte: currentFy.start, lte: currentFy.end },
        },
        _sum: { amountPaise: true },
      }),
      prisma.expense.aggregate({
        where: {
          ownerId,
          deletedAt: null,
          paidBy: PaidBy.OWNER,
          date: { gte: currentCy.start, lte: currentCy.end },
        },
        _sum: { amountPaise: true },
      }),
    ]);

    return {
      expenses,
      totalOwnerExpensePaise,
      totalTenantExpensePaise,
      financialYearTotalPaise: fyAgg._sum.amountPaise || 0,
      calendarYearTotalPaise: cyAgg._sum.amountPaise || 0,
      propertyTotals,
      unitTotals,
    };
  }

  async updateExpense(
    ownerId: string,
    expenseId: string,
    data: {
      propertyId?: string;
      unitId?: string | null;
      category?: string;
      description?: string;
      amountPaise?: number;
      date?: Date;
      paidBy?: PaidBy;
      notes?: string;
    }
  ) {
    if (!expenseId) throw new Error('Not found');
    const existing = await prisma.expense.findFirst({
      where: { id: expenseId, ownerId, deletedAt: null },
    });
    if (!existing) throw new Error('Not found');
    if (existing.recoveredInSettlementId) {
      throw new Error('Cannot edit an expense already recovered in a finalized settlement');
    }

    const nextPropertyId = data.propertyId ?? existing.propertyId;
    if (data.propertyId) {
      const prop = await prisma.property.findFirst({
        where: { id: data.propertyId, ownerId, deletedAt: null },
        select: { id: true },
      });
      if (!prop) throw new Error('Not found');
    }
    if (data.unitId) {
      const unit = await prisma.unit.findFirst({
        where: { id: data.unitId, propertyId: nextPropertyId, ownerId, deletedAt: null },
        select: { id: true },
      });
      if (!unit) throw new Error('Not found');
    }

    if (data.amountPaise !== undefined && (!Number.isInteger(data.amountPaise) || data.amountPaise <= 0)) {
      throw new Error('Expense amount must be a positive integer in paise');
    }

    let nextCategory: string | undefined;
    if (data.category !== undefined) {
      const cleanCat = data.category.trim();
      if (!cleanCat) throw new Error('Expense category is required');
      const existingCat = await prisma.expenseCategoryCatalog.findFirst({
        where: { ownerId, name: { equals: cleanCat, mode: 'insensitive' } },
      });
      nextCategory = existingCat ? existingCat.name : cleanCat;
      if (!existingCat) {
        await prisma.expenseCategoryCatalog.create({ data: { ownerId, name: cleanCat } });
      }
    }

    const updated = await prisma.expense.update({
      where: { id: expenseId },
      data: {
        propertyId: data.propertyId,
        unitId: data.unitId !== undefined ? data.unitId : undefined,
        category: nextCategory,
        description: data.description !== undefined ? data.description.trim() : undefined,
        amountPaise: data.amountPaise,
        date: data.date ? new Date(data.date) : undefined,
        paidBy: data.paidBy,
        notes: data.notes,
      },
    });

    await auditService.log({
      userId: ownerId,
      source: ActionSource.WEB,
      action: 'UPDATE_EXPENSE',
      entity: 'Expense',
      entityId: expenseId,
      before: { amountPaise: existing.amountPaise, category: existing.category },
      after: { amountPaise: updated.amountPaise, category: updated.category },
    });

    return updated;
  }

  async deleteExpense(ownerId: string, expenseId: string) {
    if (!expenseId) throw new Error('Not found');
    const existing = await prisma.expense.findFirst({
      where: { id: expenseId, ownerId, deletedAt: null },
    });
    if (!existing) throw new Error('Not found');
    if (existing.recoveredInSettlementId) {
      throw new Error('Cannot delete an expense already recovered in a finalized settlement');
    }

    await prisma.expense.update({
      where: { id: expenseId },
      data: { deletedAt: new Date() },
    });

    await auditService.log({
      userId: ownerId,
      source: ActionSource.WEB,
      action: 'DELETE_EXPENSE',
      entity: 'Expense',
      entityId: expenseId,
    });

    return { success: true };
  }

  async restoreExpense(ownerId: string, expenseId: string) {
    if (!expenseId) throw new Error('Not found');
    const existing = await prisma.expense.findFirst({
      where: { id: expenseId, ownerId, deletedAt: { not: null } },
    });
    if (!existing) throw new Error('Not found');

    const restored = await prisma.expense.update({
      where: { id: expenseId },
      data: { deletedAt: null },
    });

    await auditService.log({
      userId: ownerId,
      source: ActionSource.WEB,
      action: 'RESTORE_EXPENSE',
      entity: 'Expense',
      entityId: expenseId,
    });

    return restored;
  }
}

export const expenseService = new ExpenseService();
