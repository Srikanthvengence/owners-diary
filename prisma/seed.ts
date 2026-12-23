import { PrismaClient, UserRole, AccessStatus, UnitType, IncomeType, UnitStatus, TenancyStatus, PaymentMode, BillKind, BillStatus, VacancyStatus, VacancySource, PaidBy, FieldType } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { encryptSensitive } from '../src/lib/encryption';
import { normalizeMonth, clampDueDay } from '../src/lib/date';
import dotenv from 'dotenv';

const hashPassword = (password: string) => bcrypt.hash(password, 12);

dotenv.config();
const prisma = new PrismaClient();

const KNOWN_DEFAULT_PASSWORDS = new Set([
  'AdminPassword@1234',
  'Owner@1234',
  'admin123',
  'password',
  '123456',
]);

async function main() {
  const isProd = process.env.NODE_ENV === 'production';
  console.log(`Seeding Owners Diary database (env=${process.env.NODE_ENV || 'development'})...`);

  // 1. Initial Admin (A3: refuse in production unless ADMIN_PASSWORD is set & non-default)
  const adminEmail = process.env.ADMIN_EMAIL || 'admin@ownersdiary.in';
  const adminPhone = process.env.ADMIN_PHONE || '+919876543210';
  const envAdminPass = process.env.ADMIN_PASSWORD?.trim();

  if (isProd) {
    if (!envAdminPass || KNOWN_DEFAULT_PASSWORDS.has(envAdminPass)) {
      throw new Error(
        'Refusing to seed in production: ADMIN_PASSWORD must be set and must not be a known default password.'
      );
    }
  }

  const adminPassword = envAdminPass || 'AdminPassword@1234';
  const adminPasswordHash = await hashPassword(adminPassword);

  const existingAdmin = await prisma.user.findUnique({ where: { phone: adminPhone } });

  const admin = await prisma.user.upsert({
    where: { phone: adminPhone },
    update: {
      email: adminEmail,
      passwordHash: adminPasswordHash,
      role: UserRole.ADMIN,
      accessStatus: AccessStatus.APPROVED,
    },
    create: {
      name: 'System Administrator',
      phone: adminPhone,
      email: adminEmail,
      passwordHash: adminPasswordHash,
      role: UserRole.ADMIN,
      accessStatus: AccessStatus.APPROVED,
    },
  });

  if (!existingAdmin && !isProd) {
    console.log(`First local run — Admin seeded: ${admin.phone} / ${admin.email} (password: ${adminPassword})`);
  } else {
    console.log(`Admin ensured: ${admin.phone}`);
  }

  if (isProd) {
    console.log('Production mode: skipping demo owner and sample data.');
    return;
  }

  // 2. Approved Demo Owner (dev/test only)
  const ownerPhone = '+919888877777';
  const ownerEmail = 'owner@bengaluruhomes.in';
  const ownerPasswordHash = await hashPassword('Owner@1234');

  const owner = await prisma.user.upsert({
    where: { phone: ownerPhone },
    update: {
      accessStatus: AccessStatus.APPROVED,
      passwordHash: ownerPasswordHash,
    },
    create: {
      name: 'Naveen Kumar',
      phone: ownerPhone,
      email: ownerEmail,
      passwordHash: ownerPasswordHash,
      role: UserRole.OWNER,
      accessStatus: AccessStatus.APPROVED,
    },
  });

  console.log(`Owner seeded: ${owner.name} (${owner.phone})`);

  // Default Tenant Field Definitions for owner
  const defaultFields = [
    { label: 'Name', type: FieldType.TEXT, required: true, order: 1, isDefault: true },
    { label: 'Phone Number', type: FieldType.PHONE, required: true, order: 2, isDefault: true },
    { label: 'Aadhaar Number', type: FieldType.TEXT, required: true, order: 3, isDefault: true },
    { label: "Father's Name", type: FieldType.TEXT, required: false, order: 4, isDefault: true },
    { label: 'Emergency Contact Number', type: FieldType.PHONE, required: false, order: 5, isDefault: true },
  ];

  for (const f of defaultFields) {
    const existing = await prisma.tenantFieldDefinition.findFirst({
      where: { ownerId: owner.id, label: f.label },
    });
    if (!existing) {
      await prisma.tenantFieldDefinition.create({
        data: { ownerId: owner.id, ...f },
      });
    }
  }

  // 3. Properties in Bengaluru
  const propertiesData = [
    {
      name: 'Green Glen Residencies',
      code: 'GGR',
      address: 'Plot 42, 4th Cross, Green Glen Layout, Bellandur, Bengaluru 560103',
      notes: 'Residential G+3 building with 8 flats. Borewell + Cauvery water.',
    },
    {
      name: 'Silver Palm Heights',
      code: 'SPH',
      address: '12th Main Road, HAL 2nd Stage, Indiranagar, Bengaluru 560038',
      notes: 'Premium apartments near Metro. Individual water sub-meters installed.',
    },
    {
      name: 'Krishna Commercial Plaza',
      code: 'KCP',
      address: '80 Feet Road, 4th Block, Koramangala, Bengaluru 560034',
      notes: 'Commercial complex. Ground floor retail shops, 1st floor offices.',
    },
    {
      name: 'Royal Orchid Enclave',
      code: 'ROE',
      address: 'Sector 3, 14th Main, HSR Layout, Bengaluru 560102',
      notes: 'Family apartments with dedicated covered parking.',
    },
    {
      name: 'Golden Nest Villa Units',
      code: 'GNV',
      address: 'ECC Road, Prasanth Extension, Whitefield, Bengaluru 560066',
      notes: 'Row houses and rental units near ITPL.',
    },
  ];

  const properties = [];
  for (const p of propertiesData) {
    const prop = await prisma.property.upsert({
      where: { ownerId_code: { ownerId: owner.id, code: p.code } },
      update: {},
      create: {
        ownerId: owner.id,
        name: p.name,
        code: p.code,
        address: p.address,
        notes: p.notes,
      },
    });
    properties.push(prop);
  }

  // 4. Units for Property 1 (Green Glen Residencies)
  const ggrProp = properties[0];
  const unitsData = [
    {
      unitId: 'OD-GGR-101',
      label: 'Flat 101 (1st Floor)',
      unitType: UnitType.RESIDENTIAL,
      incomeType: IncomeType.RENT,
      fixedRent: 2400000, // ₹24,000 in paise
      fixedAdvance: 12000000, // ₹1,20,000 in paise
      waterApplicable: true,
      waterRatePaise: 25, // 25 paise per meter unit
      dueDay: 5,
      electricityDueDay: 10,
      status: UnitStatus.OCCUPIED,
    },
    {
      unitId: 'OD-GGR-102',
      label: 'Flat 102 (1st Floor)',
      unitType: UnitType.RESIDENTIAL,
      incomeType: IncomeType.RENT,
      fixedRent: 2200000, // ₹22,000
      fixedAdvance: 10000000, // ₹1,00,000
      waterApplicable: true,
      waterRatePaise: 25,
      dueDay: 5,
      electricityDueDay: 10,
      status: UnitStatus.OCCUPIED,
    },
    {
      unitId: 'OD-GGR-201',
      label: 'Flat 201 (2nd Floor)',
      unitType: UnitType.RESIDENTIAL,
      incomeType: IncomeType.LEASE,
      leaseAmount: 180000000, // ₹18,00,000 lease lump sum
      leaseTenureMonths: 36,
      leaseEndDate: new Date('2028-03-31'),
      waterApplicable: true,
      waterRatePaise: 25,
      dueDay: 5,
      electricityDueDay: 10,
      status: UnitStatus.OCCUPIED,
    },
    {
      unitId: 'OD-GGR-202',
      label: 'Flat 202 (2nd Floor)',
      unitType: UnitType.RESIDENTIAL,
      incomeType: IncomeType.RENT,
      fixedRent: 2500000, // ₹25,000
      fixedAdvance: 12500000,
      waterApplicable: true,
      waterRatePaise: 25,
      dueDay: 5,
      electricityDueDay: 10,
      status: UnitStatus.VACANT,
    },
    {
      unitId: 'OD-GGR-PENT',
      label: 'Penthouse (Self Occupied)',
      unitType: UnitType.RESIDENTIAL,
      incomeType: IncomeType.SELF_OCCUPIED,
      status: UnitStatus.SELF_OCCUPIED,
      waterApplicable: false,
      dueDay: 5,
      electricityDueDay: 10,
    },
  ];

  const units = [];
  for (const u of unitsData) {
    const unit = await prisma.unit.upsert({
      where: { unitId: u.unitId },
      update: {},
      create: {
        ownerId: owner.id,
        propertyId: ggrProp.id,
        ...u,
      },
    });
    units.push(unit);
  }

  // Units for Commercial Plaza
  const kcpProp = properties[2];
  const commUnit = await prisma.unit.upsert({
    where: { unitId: 'OD-KCP-G01' },
    update: {},
    create: {
      ownerId: owner.id,
      propertyId: kcpProp.id,
      unitId: 'OD-KCP-G01',
      label: 'Shop G-01 (Ground Floor)',
      unitType: UnitType.COMMERCIAL,
      sqft: 850,
      incomeType: IncomeType.RENT,
      fixedRent: 6500000, // ₹65,000 in paise
      fixedAdvance: 35000000, // ₹3,50,000 in paise
      waterApplicable: true,
      waterRatePaise: 35,
      dueDay: 1,
      electricityDueDay: 7,
      status: UnitStatus.OCCUPIED,
    },
  });
  units.push(commUnit);

  // 5. Tenants
  const tenant1 = await prisma.tenant.create({
    data: {
      ownerId: owner.id,
      name: 'Ramesh Gowda',
      phone: '+919845012345',
      aadhaarEncrypted: encryptSensitive('451278963214'),
      aadhaarLast4: '3214',
      fatherName: 'Venkatesh Gowda',
      emergencyContact: '+919845099999',
      occupantsCount: 3,
    },
  });

  const tenant2 = await prisma.tenant.create({
    data: {
      ownerId: owner.id,
      name: 'Suresh Hegde',
      phone: '+919731234567',
      aadhaarEncrypted: encryptSensitive('987654321012'),
      aadhaarLast4: '1012',
      fatherName: 'Ananth Hegde',
      emergencyContact: '+919731299999',
      occupantsCount: 2,
    },
  });

  // 6. Tenancies & Advance Records
  // Unit 101 -> Tenant 1 (Rent)
  const tenancy1 = await prisma.tenancy.create({
    data: {
      unitId: units[0].id,
      tenantId: tenant1.id,
      incomeType: IncomeType.RENT,
      startDate: new Date('2026-01-01'),
      agreedRentPaise: units[0].fixedRent,
      agreedAdvancePaise: units[0].fixedAdvance,
      status: TenancyStatus.ACTIVE,
    },
  });

  const advanceRecord1 = await prisma.advanceRecord.create({
    data: {
      tenancyId: tenancy1.id,
      kind: 'ADVANCE',
      fixedAmount: 12000000, // ₹1,20,000
      receivedAmount: 12000000,
      receivedDate: new Date('2026-01-01'),
      mode: PaymentMode.BANK_TRANSFER,
      balance: 0,
    },
  });

  await prisma.receipt.create({
    data: {
      advanceRecordId: advanceRecord1.id,
      amountPaise: 12000000,
      date: new Date('2026-01-01'),
      mode: PaymentMode.BANK_TRANSFER,
      enteredBy: owner.name,
      note: 'Full security deposit received via NEFT',
    },
  });

  // Unit 102 -> Tenant 2 (Partial Advance case)
  const tenancy2 = await prisma.tenancy.create({
    data: {
      unitId: units[1].id,
      tenantId: tenant2.id,
      incomeType: IncomeType.RENT,
      startDate: new Date('2026-02-01'),
      agreedRentPaise: units[1].fixedRent,
      agreedAdvancePaise: units[1].fixedAdvance,
      status: TenancyStatus.ACTIVE,
    },
  });

  const advanceRecord2 = await prisma.advanceRecord.create({
    data: {
      tenancyId: tenancy2.id,
      kind: 'ADVANCE',
      fixedAmount: 10000000, // ₹1,00,000
      receivedAmount: 7000000, // ₹70,000 received (partial)
      receivedDate: new Date('2026-02-01'),
      mode: PaymentMode.UPI,
      balance: 3000000, // ₹30,000 balance
      nextDueDate: new Date('2026-12-15'),
      notes: 'Tenant promised remaining ₹30,000 by mid-month',
    },
  });

  await prisma.receipt.create({
    data: {
      advanceRecordId: advanceRecord2.id,
      amountPaise: 7000000,
      date: new Date('2026-02-01'),
      mode: PaymentMode.UPI,
      enteredBy: owner.name,
      note: 'Partial deposit via Google Pay',
    },
  });

  // 7. Bills & Payment Scenarios
  // Tenancy 1: Paid rent for previous months, overdue for current month
  const m1 = normalizeMonth(new Date('2026-10-01'));
  const bill1 = await prisma.bill.create({
    data: {
      unitId: units[0].id,
      tenancyId: tenancy1.id,
      month: m1,
      kind: BillKind.RENT,
      amountPaise: 2400000,
      dueDate: clampDueDay(2026, 9, 5),
      status: BillStatus.PAID,
    },
  });

  await prisma.receipt.create({
    data: {
      billId: bill1.id,
      amountPaise: 2400000,
      date: new Date('2026-10-04'),
      mode: PaymentMode.UPI,
      enteredBy: owner.name,
      note: 'October rent paid on time',
    },
  });

  // Water reading & bill for October
  await prisma.waterReading.create({
    data: {
      unitId: units[0].id,
      month: m1,
      previousReading: 120,
      currentReading: 152,
      unitsConsumed: 32,
      ratePaiseUsed: 25,
      amountPaise: 800, // 32 * 25 = 800 paise (₹8)
    },
  });

  // November Bill: Overdue
  const m2 = normalizeMonth(new Date('2026-11-01'));
  await prisma.bill.create({
    data: {
      unitId: units[0].id,
      tenancyId: tenancy1.id,
      month: m2,
      kind: BillKind.RENT,
      amountPaise: 2400000,
      dueDate: clampDueDay(2026, 10, 5),
      status: BillStatus.UNPAID,
    },
  });

  // Expenses for Green Glen Residencies
  await prisma.expense.create({
    data: {
      ownerId: owner.id,
      propertyId: ggrProp.id,
      category: 'Plumbing',
      description: 'Overhead tank sensor replacement and valve repair',
      amountPaise: 380000, // ₹3,800
      date: new Date('2026-10-14'),
      paidBy: PaidBy.OWNER,
    },
  });

  await prisma.expense.create({
    data: {
      ownerId: owner.id,
      propertyId: ggrProp.id,
      unitId: units[0].id,
      category: 'Electrical',
      description: 'Switchboard sparking fix (reimbursed by tenant)',
      amountPaise: 95000, // ₹950
      date: new Date('2026-11-02'),
      paidBy: PaidBy.TENANT,
    },
  });

  // G6: Vacated-pending-settlement unit + owner-paid unit repair for discharge/settlement testing
  const vacatedUnit = await prisma.unit.upsert({
    where: { unitId: 'OD-GGR-103' },
    update: {},
    create: {
      ownerId: owner.id,
      propertyId: ggrProp.id,
      unitId: 'OD-GGR-103',
      label: 'Flat 103 (Vacated - Pending Settlement)',
      unitType: UnitType.RESIDENTIAL,
      incomeType: IncomeType.RENT,
      fixedRent: 2100000, // ₹21,000
      fixedAdvance: 10000000, // ₹1,00,000
      waterApplicable: true,
      waterRatePaise: 25,
      dueDay: 5,
      electricityDueDay: 10,
      status: UnitStatus.VACANT,
      vacantSince: normalizeMonth(new Date('2026-11-01')),
    },
  });

  const existingTenant3 = await prisma.tenant.findFirst({
    where: { ownerId: owner.id, phone: '+919900112233' },
  });
  const tenant3 =
    existingTenant3 ??
    (await prisma.tenant.create({
      data: {
        ownerId: owner.id,
        name: 'Karthik Rao',
        phone: '+919900112233',
        aadhaarEncrypted: encryptSensitive('551122334455'),
        aadhaarLast4: '4455',
        fatherName: 'Subba Rao',
        emergencyContact: '+919900119999',
        occupantsCount: 2,
      },
    }));

  const existingVacatedTenancy = await prisma.tenancy.findFirst({
    where: { unitId: vacatedUnit.id, tenantId: tenant3.id, status: TenancyStatus.VACATED },
  });
  if (!existingVacatedTenancy) {
    const vacatedTenancy = await prisma.tenancy.create({
      data: {
        unitId: vacatedUnit.id,
        tenantId: tenant3.id,
        incomeType: IncomeType.RENT,
        startDate: new Date('2025-11-01'),
        endDate: normalizeMonth(new Date('2026-11-01')),
        agreedRentPaise: vacatedUnit.fixedRent,
        agreedAdvancePaise: vacatedUnit.fixedAdvance,
        status: TenancyStatus.VACATED,
      },
    });

    const adv3 = await prisma.advanceRecord.create({
      data: {
        tenancyId: vacatedTenancy.id,
        kind: 'ADVANCE',
        fixedAmount: 10000000,
        receivedAmount: 10000000,
        receivedDate: new Date('2025-11-01'),
        mode: PaymentMode.BANK_TRANSFER,
        balance: 0,
      },
    });

    await prisma.receipt.create({
      data: {
        advanceRecordId: adv3.id,
        amountPaise: 10000000,
        date: new Date('2025-11-01'),
        mode: PaymentMode.BANK_TRANSFER,
        enteredBy: owner.name,
        note: 'Full security deposit for Flat 103',
      },
    });

    await prisma.bill.create({
      data: {
        unitId: vacatedUnit.id,
        tenancyId: vacatedTenancy.id,
        month: normalizeMonth(new Date('2026-10-01')),
        kind: BillKind.RENT,
        amountPaise: 2100000,
        dueDate: clampDueDay(2026, 9, 5),
        status: BillStatus.UNPAID,
      },
    });

    await prisma.vacancyClaim.upsert({
      where: {
        unitId_month: {
          unitId: vacatedUnit.id,
          month: normalizeMonth(new Date('2026-11-01')),
        },
      },
      update: {},
      create: {
        unitId: vacatedUnit.id,
        month: normalizeMonth(new Date('2026-11-01')),
        effectiveMonth: normalizeMonth(new Date('2026-11-01')),
        source: VacancySource.RENT,
        rentAmountThatMonth: 2100000,
        receivableThatMonth: 0,
        status: VacancyStatus.ACTIVE,
        reason: 'Tenant vacated keys on 31 Oct; settlement pending',
      },
    });

    await prisma.expense.create({
      data: {
        ownerId: owner.id,
        propertyId: ggrProp.id,
        unitId: vacatedUnit.id,
        category: 'Carpentry',
        description: 'Broken bedroom door latch replacement',
        amountPaise: 185000, // ₹1,850 owner-paid unit repair recoverable at settlement
        date: new Date('2026-11-03'),
        paidBy: PaidBy.OWNER,
      },
    });
  }

  console.log('Seeding completed successfully!');
}

main()
  .catch((e) => {
    console.error('Seeding error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
