import { prisma } from '@/lib/prisma';
import { BillKind, BillStatus, UnitType, IncomeType, UnitStatus, PaidBy, TenancyStatus } from '@prisma/client';
import { getFinancialYearDates, getCalendarYearDates, isOverdueIST, getDaysOverdue } from '@/lib/date';
import { billBalancePaise } from './billing.service';

export interface DashboardMetricsFilter {
  periodType: 'FY' | 'CY';
  yearValue: string; // "2025-26" for FY or "2026" for CY
}

export class DashboardService {
  async getDashboardData(ownerId: string, filter: DashboardMetricsFilter) {
    const { start, end } =
      filter.periodType === 'FY'
        ? getFinancialYearDates(filter.yearValue)
        : getCalendarYearDates(parseInt(filter.yearValue, 10));

    // 1. Fetch properties & units
    const properties = await prisma.property.findMany({
      where: { ownerId, deletedAt: null },
      include: {
        units: {
          where: { deletedAt: null },
          include: {
            tenancies: {
              where: { status: 'ACTIVE' },
              include: { tenant: true },
            },
          },
        },
      },
    });

    const allUnits = properties.flatMap((p) => p.units);

    // 2. Unit counts & Occupancy Breakdown
    let totalVacant = 0;
    let totalSelfOccupied = 0;
    let residentialRented = 0;
    let residentialLeased = 0;
    let commercialRented = 0;
    let commercialLeased = 0;

    for (const u of allUnits) {
      if (u.status === UnitStatus.VACANT) totalVacant++;
      else if (u.status === UnitStatus.SELF_OCCUPIED) totalSelfOccupied++;
      else {
        if (u.unitType === UnitType.RESIDENTIAL) {
          if (u.incomeType === IncomeType.RENT) residentialRented++;
          else if (u.incomeType === IncomeType.LEASE) residentialLeased++;
        } else {
          if (u.incomeType === IncomeType.RENT) commercialRented++;
          else if (u.incomeType === IncomeType.LEASE) commercialLeased++;
        }
      }
    }

    // 3. Receipts in period (Actual cash accounting)
    // Only receipts on Bills count as income. Receipts on AdvanceRecords are refundable liabilities!
    const billReceiptsInPeriod = await prisma.receipt.findMany({
      where: {
        OR: [
          { bill: { unit: { ownerId } } },
          { settlementDue: { ownerId } },
        ],
        date: { gte: start, lte: end },
      },
      include: {
        bill: {
          include: { unit: true },
        },
      },
    });

    let rentReceivedInPeriod = 0;
    let waterReceivedInPeriod = 0;
    let electricityReceivedInPeriod = 0;
    let otherReceivedInPeriod = 0;

    for (const r of billReceiptsInPeriod) {
      if (r.settlementDueId) {
        otherReceivedInPeriod += r.amountPaise;
        continue;
      }
      if (!r.bill) continue;
      if (r.bill.kind === BillKind.RENT) rentReceivedInPeriod += r.amountPaise;
      else if (r.bill.kind === BillKind.WATER) waterReceivedInPeriod += r.amountPaise;
      else if (r.bill.kind === BillKind.ELECTRICITY) electricityReceivedInPeriod += r.amountPaise;
      else if (r.bill.kind === BillKind.OTHER) otherReceivedInPeriod += r.amountPaise;
    }

    const totalIncomeInPeriod =
      rentReceivedInPeriod +
      waterReceivedInPeriod +
      electricityReceivedInPeriod +
      otherReceivedInPeriod;

    // 4. Bills generated in period (for "Billed vs Received" metric, excluding VACANT_WAIVED)
    const billsInPeriod = await prisma.bill.findMany({
      where: {
        unit: { ownerId },
        month: { gte: start, lte: end },
        status: { not: BillStatus.VACANT_WAIVED },
      },
    });
    const totalBilledInPeriod = billsInPeriod.reduce((sum, b) => sum + b.amountPaise, 0);

    // 5. Expenses in period (Owner-paid only)
    const expensesInPeriod = await prisma.expense.findMany({
      where: {
        ownerId,
        paidBy: PaidBy.OWNER,
        date: { gte: start, lte: end },
        deletedAt: null,
      },
    });
    const totalExpensesInPeriod = expensesInPeriod.reduce((sum, e) => sum + e.amountPaise, 0);

    // Profit / Loss = Actual Income received - Actual Expenses paid
    const profitLossInPeriod = totalIncomeInPeriod - totalExpensesInPeriod;

    // 6. Liabilities (Advances & Lease Amounts - Kept strictly separate from income, includes VACATED pending settlement)
    const advanceRecords = await prisma.advanceRecord.findMany({
      where: {
        tenancy: { unit: { ownerId }, status: { in: [TenancyStatus.ACTIVE, TenancyStatus.VACATED] } },
      },
    });

    let totalAdvanceLiability = 0;
    let totalLeaseLiability = 0;

    for (const ar of advanceRecords) {
      if (ar.kind === 'LEASE_AMOUNT') {
        totalLeaseLiability += ar.receivedAmount;
      } else {
        totalAdvanceLiability += ar.receivedAmount;
      }
    }

    // 7. Overdue Bills List
    const unpaidBills = await prisma.bill.findMany({
      where: {
        unit: { ownerId },
        status: { in: [BillStatus.UNPAID, BillStatus.PARTIAL] },
      },
      include: {
        unit: { include: { property: true } },
        tenancy: { include: { tenant: true } },
        receipts: true,
      },
    });

    const overdueList = [];
    let totalOverduePaise = 0;

    for (const b of unpaidBills) {
      if (isOverdueIST(b.dueDate, b.promisedDate)) {
        const balance = billBalancePaise(b);
        if (balance > 0) {
          totalOverduePaise += balance;
          overdueList.push({
            billId: b.id,
            propertyId: b.unit.propertyId,
            propertyName: b.unit.property.name,
            unitId: b.unit.id,
            unitCode: b.unit.unitId,
            tenantName: b.tenancy?.tenant.name || 'Tenant',
            tenantPhone: b.tenancy?.tenant.phone || '',
            billKind: b.kind,
            month: b.month,
            dueDate: b.dueDate,
            promisedDate: b.promisedDate,
            balancePaise: balance,
            daysOverdue: getDaysOverdue(b.dueDate, b.promisedDate),
          });
        }
      }
    }

    // Sort overdue by longest overdue first
    overdueList.sort((a, b) => b.daysOverdue - a.daysOverdue);

    // 8. Upcoming Lease Expiries (within 60 days)
    const sixtyDaysLater = new Date();
    sixtyDaysLater.setDate(sixtyDaysLater.getDate() + 60);

    const upcomingLeaseExpiries = allUnits
      .filter((u) => u.incomeType === IncomeType.LEASE && u.leaseEndDate && u.leaseEndDate <= sixtyDaysLater)
      .map((u) => ({
        unitId: u.id,
        unitCode: u.unitId,
        label: u.label,
        leaseEndDate: u.leaseEndDate,
        leaseAmount: u.leaseAmount,
      }));

    // 9. Total active tenants onboarded
    const activeTenantsCount = await prisma.tenancy.count({
      where: {
        unit: { ownerId },
        status: 'ACTIVE',
      },
    });

    return {
      period: { start, end, label: filter.yearValue },
      headline: {
        rentReceivedPaise: rentReceivedInPeriod,
        totalIncomePaise: totalIncomeInPeriod,
        totalExpensesPaise: totalExpensesInPeriod,
        profitLossPaise: profitLossInPeriod,
        totalBilledPaise: totalBilledInPeriod,
      },
      liabilities: {
        totalAdvanceReceivedPaise: totalAdvanceLiability,
        totalLeaseReceivedPaise: totalLeaseLiability,
      },
      overdue: {
        totalOverduePaise,
        list: overdueList,
      },
      occupancy: {
        totalUnits: allUnits.length,
        vacantUnits: totalVacant,
        selfOccupiedUnits: totalSelfOccupied,
        residentialRented,
        residentialLeased,
        commercialRented,
        commercialLeased,
        activeTenantsCount,
      },
      upcomingLeaseExpiries,
    };
  }
}

export const dashboardService = new DashboardService();
