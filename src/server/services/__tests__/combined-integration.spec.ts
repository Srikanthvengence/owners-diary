import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { prisma } from '@/lib/prisma';
import {
  AccessStatus,
  BillKind,
  BillStatus,
  IncomeType,
  PaidBy,
  PaymentMode,
  TenancyStatus,
  UnitStatus,
  UnitType,
  UserRole,
  VacancySource,
  VacancyStatus,
} from '@prisma/client';
import { billingService } from '@/server/services/billing.service';
import { waterService } from '@/server/services/water.service';
import { electricityService } from '@/server/services/electricity.service';
import { vacancyService } from '@/server/services/vacancy.service';
import { advanceService } from '@/server/services/advance.service';
import { expenseService } from '@/server/services/expense.service';
import { tenantService } from '@/server/services/tenant.service';
import { settlementService } from '@/server/services/settlement.service';
import { assetService } from '@/server/services/asset.service';
import { normalizeMonth } from '@/lib/date';

const runSuffix = Date.now().toString();
let ownerAId = '';
let ownerBId = '';
let propAId = '';
let unitAId = '';
let unitA2Id = '';
let tenancyAId = '';
let advanceAId = '';
let billAId = '';
let expenseAId = '';

describe('Combined Fixes Integration (A1 IDOR, B1, B3, B6, G1, G2, G4, G5)', () => {
  beforeAll(async () => {
    const ownerA = await prisma.user.create({
      data: {
        name: 'Test Owner A',
        phone: `+9190001${runSuffix.slice(-5)}`,
        email: `ownera_${runSuffix}@test.local`,
        role: UserRole.OWNER,
        accessStatus: AccessStatus.APPROVED,
      },
    });
    ownerAId = ownerA.id;

    const ownerB = await prisma.user.create({
      data: {
        name: 'Test Owner B',
        phone: `+9190002${runSuffix.slice(-5)}`,
        email: `ownerb_${runSuffix}@test.local`,
        role: UserRole.OWNER,
        accessStatus: AccessStatus.APPROVED,
      },
    });
    ownerBId = ownerB.id;

    const propA = await prisma.property.create({
      data: {
        ownerId: ownerAId,
        name: 'Test Prop A',
        code: `PA${runSuffix.slice(-3)}`,
        address: 'Bengaluru',
      },
    });
    propAId = propA.id;

    const unitA = await prisma.unit.create({
      data: {
        ownerId: ownerAId,
        propertyId: propAId,
        unitId: `OD-TST-${runSuffix.slice(-4)}A`,
        label: 'Flat 1',
        unitType: UnitType.RESIDENTIAL,
        incomeType: IncomeType.RENT,
        fixedRent: 2000000, // ₹20,000
        fixedAdvance: 10000000, // ₹1,00,000
        waterApplicable: true,
        waterRatePaise: 30,
        status: UnitStatus.VACANT,
      },
    });
    unitAId = unitA.id;

    const unitA2 = await prisma.unit.create({
      data: {
        ownerId: ownerAId,
        propertyId: propAId,
        unitId: `OD-TST-${runSuffix.slice(-4)}B`,
        label: 'Flat 2',
        unitType: UnitType.RESIDENTIAL,
        incomeType: IncomeType.RENT,
        fixedRent: 1500000,
        fixedAdvance: 7500000,
        waterApplicable: true,
        waterRatePaise: 25,
        status: UnitStatus.VACANT,
      },
    });
    unitA2Id = unitA2.id;

    // G2: Reject below unit fixed rent / advance
    await expect(
      tenantService.onboardTenant({
        ownerId: ownerAId,
        unitId: unitAId,
        name: 'Low Rent Tenant',
        phone: `+9198881${runSuffix.slice(-5)}`,
        startDate: new Date(),
        agreedRentPaise: 1500000, // below 2000000
        agreedAdvancePaise: 10000000,
        enteredBy: 'Test Owner A',
      })
    ).rejects.toThrow(/less than unit fixed rent/);

    await expect(
      tenantService.onboardTenant({
        ownerId: ownerAId,
        unitId: unitAId,
        name: 'Low Adv Tenant',
        phone: `+9198882${runSuffix.slice(-5)}`,
        startDate: new Date(),
        agreedRentPaise: 2000000,
        agreedAdvancePaise: 5000000, // below 10000000
        enteredBy: 'Test Owner A',
      })
    ).rejects.toThrow(/less than unit fixed advance/);

    // Valid onboarding for unitA (without opening water reading by deleting it after to test B6)
    const onboarded = await tenantService.onboardTenant({
      ownerId: ownerAId,
      unitId: unitAId,
      name: 'Valid Tenant A',
      phone: `+9198883${runSuffix.slice(-5)}`,
      startDate: new Date(),
      agreedRentPaise: 2200000,
      agreedAdvancePaise: 10000000,
      advanceReceivedPaise: 10000000,
      enteredBy: 'Test Owner A',
    });
    tenancyAId = onboarded.tenancy.id;
    advanceAId = onboarded.advanceRecord.id;

    // Remove auto-created opening water reading on unitA so we can test B6 cleanly
    await prisma.waterReading.deleteMany({ where: { unitId: unitAId } });
  }, 20000);

  afterAll(async () => {
    if (ownerAId) await prisma.user.deleteMany({ where: { id: { in: [ownerAId, ownerBId] } } });
  });

  it('B1: generateMonthlyBills is idempotent and handles concurrent calls without duplicates', async () => {
    const thisMonth = normalizeMonth(new Date());
    await Promise.all([
      billingService.generateMonthlyBills(ownerAId, thisMonth),
      billingService.generateMonthlyBills(ownerAId, thisMonth),
      billingService.generateMonthlyBills(ownerAId, thisMonth),
    ]);

    const bills = await prisma.bill.findMany({
      where: { unitId: unitAId, month: thisMonth, kind: BillKind.RENT },
    });
    expect(bills.length).toBe(1);
    billAId = bills[0].id;
  });

  it('B6: Water & Electricity reject first reading without openingReading, and succeed when openingReading supplied', async () => {
    const thisMonth = normalizeMonth(new Date());

    await expect(
      waterService.recordWaterReading({
        ownerId: ownerAId,
        unitId: unitAId,
        month: thisMonth,
        currentReading: 1200,
        enteredBy: 'Owner A',
      })
    ).rejects.toThrow('Enter the opening meter reading first');

    await expect(
      electricityService.recordMeterReading({
        ownerId: ownerAId,
        unitId: unitAId,
        month: thisMonth,
        currentReading: 5000,
        enteredBy: 'Owner A',
      })
    ).rejects.toThrow('Enter the opening meter reading first');

    const waterRes = await waterService.recordWaterReading({
      ownerId: ownerAId,
      unitId: unitAId,
      month: thisMonth,
      openingReading: 1050,
      currentReading: 1200,
      enteredBy: 'Owner A',
    });
    expect(waterRes.reading.unitsConsumed).toBe(150);
    expect(waterRes.reading.amountPaise).toBe(4500); // 150 * 30 paise = ₹45.00
  });

  it('A1: Owner B cannot act on Owner A records (IDOR returns Not found)', async () => {
    const thisMonth = normalizeMonth(new Date());

    await expect(
      billingService.recordBillPayment({
        ownerId: ownerBId,
        billId: billAId,
        amountPaise: 10000,
        mode: PaymentMode.UPI,
        enteredBy: 'Owner B',
      })
    ).rejects.toThrow('Not found');

    await expect(
      waterService.recordWaterReading({
        ownerId: ownerBId,
        unitId: unitAId,
        month: thisMonth,
        currentReading: 1210,
        enteredBy: 'Owner B',
      })
    ).rejects.toThrow('Not found');

    await expect(
      vacancyService.claimVacancy({
        ownerId: ownerBId,
        unitId: unitAId,
        month: thisMonth,
        enteredBy: 'Owner B',
      })
    ).rejects.toThrow('Not found');

    await expect(
      advanceService.recordAdvanceReceipt({
        ownerId: ownerBId,
        advanceRecordId: advanceAId,
        amountPaise: 10000,
        mode: PaymentMode.UPI,
        enteredBy: 'Owner B',
      })
    ).rejects.toThrow('Not found');

    await expect(
      expenseService.createExpense({
        ownerId: ownerBId,
        propertyId: propAId,
        category: 'Plumbing',
        description: 'IDOR attempt',
        amountPaise: 50000,
        date: new Date(),
        enteredBy: 'Owner B',
      })
    ).rejects.toThrow('Not found');

    await expect(
      assetService.issueAsset({
        ownerId: ownerBId,
        unitId: unitAId,
        assetName: 'Fan',
        quantity: 1,
        enteredBy: 'Owner B',
      })
    ).rejects.toThrow('Not found');

    await expect(settlementService.calculateSettlement(ownerBId, unitAId)).rejects.toThrow('Not found');
  });

  it('B3 + G5: Claim vacancy preserves bill amounts, marks VACATED + VACANT, blocks onboarding, and Revoke restores exact amounts', async () => {
    const thisMonth = normalizeMonth(new Date());
    const claim = await vacancyService.claimVacancy({
      ownerId: ownerAId,
      unitId: unitAId,
      month: thisMonth,
      vacancySource: VacancySource.RENT,
      reason: 'Tenant left',
      enteredBy: 'Owner A',
    });
    expect(claim.status).toBe(VacancyStatus.ACTIVE);

    // Unit is VACANT, Tenancy is VACATED, Ledger balance is 0
    const unitAfterClaim = await prisma.unit.findUnique({ where: { id: unitAId } });
    expect(unitAfterClaim?.status).toBe(UnitStatus.VACANT);

    const ledgerWaived = await billingService.getUnitLedgerForMonth(unitAId, thisMonth, BillKind.RENT);
    expect(ledgerWaived.balancePaise).toBe(0);

    // G5: Onboarding blocked while VACATED tenancy is pending settlement
    await expect(
      tenantService.onboardTenant({
        ownerId: ownerAId,
        unitId: unitAId,
        name: 'New Tenant Blocked',
        phone: `+9198884${runSuffix.slice(-5)}`,
        startDate: new Date(),
        enteredBy: 'Owner A',
      })
    ).rejects.toThrow(/Settlement pending/);

    // A1: Owner B cannot revoke Owner A's claim
    await expect(vacancyService.revokeVacancy(ownerBId, claim.id, 'Owner B')).rejects.toThrow('Not found');

    // B3: Revoke restores amounts & status
    const revoked = await vacancyService.revokeVacancy(ownerAId, claim.id, 'Owner A');
    expect(revoked.status).toBe(VacancyStatus.REVOKED);

    const rentBillRestored = await prisma.bill.findUnique({ where: { id: billAId } });
    expect(rentBillRestored?.status).toBe(BillStatus.UNPAID);
    expect(rentBillRestored?.amountPaise).toBe(2200000);

    const waterLedgerRestored = await billingService.getUnitLedgerForMonth(unitAId, thisMonth, BillKind.WATER);
    expect(waterLedgerRestored.thisMonthBillPaise).toBe(4500);
    expect(waterLedgerRestored.balancePaise).toBe(4500);
  });

  it('G1 + G4: Owner-paid unit repair is recovered in settlement, tenant-paid & property-level excluded, DEPOSIT_ADJUSTMENT created', async () => {
    // Owner-paid unit repair
    const unitRepair = await expenseService.createExpense({
      ownerId: ownerAId,
      propertyId: propAId,
      unitId: unitAId,
      category: 'plumbing',
      description: 'Tap replacement',
      amountPaise: 150000, // ₹1,500
      date: new Date(),
      paidBy: PaidBy.OWNER,
      enteredBy: 'Owner A',
    });
    expenseAId = unitRepair.id;

    // Tenant-paid unit repair (should NOT appear in owner totals or settlement)
    await expenseService.createExpense({
      ownerId: ownerAId,
      propertyId: propAId,
      unitId: unitAId,
      category: 'PLUMBING', // case-insensitive dedupe
      description: 'Tenant paid fix',
      amountPaise: 50000,
      date: new Date(),
      paidBy: PaidBy.TENANT,
      enteredBy: 'Owner A',
    });

    // Case-insensitive catalog dedupe check
    const cats = await expenseService.getExpenseCategories(ownerAId);
    const plumbingCats = cats.filter((c) => c.name.toLowerCase() === 'plumbing');
    expect(plumbingCats.length).toBe(1);

    // Property-level expense (should NOT appear in unit settlement)
    await expenseService.createExpense({
      ownerId: ownerAId,
      propertyId: propAId,
      unitId: null,
      category: 'Common Area',
      description: 'Gate painting',
      amountPaise: 300000,
      date: new Date(),
      paidBy: PaidBy.OWNER,
      enteredBy: 'Owner A',
    });

    const draft = await settlementService.calculateSettlement(ownerAId, unitAId);
    const repairLines = draft.lineItems.filter((li) => li.category === 'REPAIR_RECOVERY');
    expect(repairLines.length).toBe(1);
    expect(repairLines[0].expenseId).toBe(expenseAId);
    expect(repairLines[0].amountPaise).toBe(150000);

    // Finalize settlement
    const settlement = await settlementService.finalizeSettlement({
      ownerId: ownerAId,
      tenancyId: tenancyAId,
      lineItems: draft.lineItems,
      enteredBy: 'Owner A',
    });

    // Verify expense marked recovered & locked from edit/delete
    const updatedExp = await prisma.expense.findUnique({ where: { id: expenseAId } });
    expect(updatedExp?.recoveredInSettlementId).toBe(settlement.id);
    await expect(expenseService.deleteExpense(ownerAId, expenseAId)).rejects.toThrow(/recovered in a finalized settlement/);

    // Verify DEPOSIT_ADJUSTMENT receipt created & bills marked PAID
    const depositReceipts = await prisma.receipt.findMany({
      where: { billId: billAId, mode: PaymentMode.DEPOSIT_ADJUSTMENT },
    });
    expect(depositReceipts.length).toBe(1);

    const settledBill = await prisma.bill.findUnique({ where: { id: billAId } });
    expect(settledBill?.status).toBe(BillStatus.PAID);

    // Verify tenancy ENDED & unit VACANT
    const endedTenancy = await prisma.tenancy.findUnique({ where: { id: tenancyAId } });
    expect(endedTenancy?.status).toBe(TenancyStatus.ENDED);

    const vacantUnit = await prisma.unit.findUnique({ where: { id: unitAId } });
    expect(vacantUnit?.status).toBe(UnitStatus.VACANT);
  });
});
