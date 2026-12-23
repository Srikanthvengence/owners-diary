import Papa from 'papaparse';
import { prisma } from '@/lib/prisma';
import { UnitType, IncomeType, PaymentMode, ActionSource, UnitStatus } from '@prisma/client';
import { normalizeMonth, clampDueDay } from '@/lib/date';
import { auditService } from './audit.service';
import { encryptSensitive } from '@/lib/encryption';

export interface ModuleSampleCsv {
  module: string;
  filename: string;
  headers: string[];
  sampleRows: string[][];
  formatNotes: string;
}

export class ImportExportService {
  /**
   * Returns sample CSV definitions with realistic Indian data for each module.
   */
  getSampleCsv(moduleName: string): ModuleSampleCsv {
    switch (moduleName) {
      case 'properties':
        return {
          module: 'properties',
          filename: 'owners_diary_properties_sample.csv',
          headers: ['Property Name', 'Property Code (3-4 chars)', 'Address', 'Notes'],
          sampleRows: [
            ['Green Glen Residencies', 'GGR', 'Plot 42, Bellandur, Bengaluru 560103', 'G+3 building with 8 flats'],
            ['Silver Palm Heights', 'SPH', '12th Main Road, Indiranagar, Bengaluru 560038', 'Near Indiranagar Metro Station'],
          ],
          formatNotes: 'Property Code must be 3-4 letters and unique for your account.',
        };

      case 'units':
        return {
          module: 'units',
          filename: 'owners_diary_units_sample.csv',
          headers: [
            'Property Code',
            'Unit Label',
            'Unit Type (RESIDENTIAL/COMMERCIAL)',
            'Sq Ft (if COMMERCIAL)',
            'Income Type (RENT/LEASE/SELF_OCCUPIED)',
            'Fixed Monthly Rent (INR)',
            'Fixed Advance (INR)',
            'Water Applicable (YES/NO)',
            'Water Rate (Paise per unit)',
            'Rent Due Day (1-31)',
            'Electricity Due Day (1-31)',
          ],
          sampleRows: [
            ['GGR', 'Flat 101', 'RESIDENTIAL', '', 'RENT', '24000', '120000', 'YES', '25', '5', '10'],
            ['GGR', 'Shop G-01', 'COMMERCIAL', '650', 'RENT', '45000', '250000', 'YES', '30', '1', '7'],
            ['SPH', 'Penthouse', 'RESIDENTIAL', '', 'SELF_OCCUPIED', '0', '0', 'NO', '0', '5', '10'],
          ],
          formatNotes: 'Property Code must match an existing property. Money in whole Rupees.',
        };

      case 'tenants':
        return {
          module: 'tenants',
          filename: 'owners_diary_tenants_sample.csv',
          headers: [
            'Unit ID (OD-...)',
            'Tenant Name',
            'Phone Number (+91...)',
            'Aadhaar Number (12 digits)',
            'Father Name',
            'Emergency Contact Phone',
            'Occupants Count',
            'Move-in Date (YYYY-MM-DD)',
            'Initial Advance Received (INR)',
            'Opening Water Meter Reading',
          ],
          sampleRows: [
            ['OD-GGR-001', 'Ramesh Gowda', '+919845012345', '451278963214', 'Venkatesh Gowda', '+919845099999', '3', '2026-01-01', '120000', '100.5'],
            ['OD-GGR-002', 'Priya Venkatesh', '+919731234567', '987654321012', 'Venkatesh Murthy', '+919731299999', '2', '2026-02-01', '100000', '210.0'],
          ],
          formatNotes: 'Unit ID must match a vacant unit. Aadhaar is encrypted at rest.',
        };

      case 'rent_payments':
        return {
          module: 'rent_payments',
          filename: 'owners_diary_rent_payments_sample.csv',
          headers: ['Unit ID', 'Month (YYYY-MM)', 'Amount Received (INR)', 'Payment Date (YYYY-MM-DD)', 'Mode (UPI/CASH/BANK_TRANSFER)', 'Notes'],
          sampleRows: [
            ['OD-GGR-001', '2026-10', '24000', '2026-10-04', 'UPI', 'Paid via GPay on time'],
            ['OD-GGR-002', '2026-10', '22000', '2026-10-05', 'BANK_TRANSFER', 'IMPS transfer'],
          ],
          formatNotes: 'Payment will apply to specified month or oldest unpaid bill.',
        };

      case 'water_readings':
        return {
          module: 'water_readings',
          filename: 'owners_diary_water_readings_sample.csv',
          headers: ['Unit ID', 'Month (YYYY-MM)', 'Current Meter Reading'],
          sampleRows: [
            ['OD-GGR-001', '2026-10', '152.0'],
            ['OD-GGR-002', '2026-10', '245.5'],
          ],
          formatNotes: 'Current reading must be greater than or equal to previous reading.',
        };

      default:
        return {
          module: 'expenses',
          filename: 'owners_diary_expenses_sample.csv',
          headers: ['Property Code', 'Unit ID (optional)', 'Category', 'Description', 'Amount (INR)', 'Date (YYYY-MM-DD)', 'Paid By (OWNER/TENANT)'],
          sampleRows: [
            ['GGR', '', 'Plumbing', 'Overhead tank repair and cleaning', '3500', '2026-10-15', 'OWNER'],
            ['GGR', 'OD-GGR-001', 'Electrical', 'Switchboard fixture replacement', '800', '2026-11-02', 'TENANT'],
          ],
          formatNotes: 'Leave Unit ID blank for whole-property expenses.',
        };
    }
  }

  /**
   * Generates CSV string for sample file download.
   */
  generateSampleCsvContent(moduleName: string): string {
    const def = this.getSampleCsv(moduleName);
    const commentNote = `# NOTE: ${def.formatNotes}\n`;
    const csvData = Papa.unparse({
      fields: def.headers,
      data: def.sampleRows,
    });
    return commentNote + csvData;
  }

  /**
   * Validates uploaded CSV rows before committing.
   * Returns row-by-row validation feedback in plain language.
   */
  async validateCsvUpload(ownerId: string, moduleName: string, csvContent: string) {
    const parseResult = Papa.parse(csvContent, {
      header: true,
      skipEmptyLines: 'greedy',
      comments: '#',
    });

    const rows = parseResult.data as Record<string, string>[];
    const previewRows = [];
    let validCount = 0;
    let errorCount = 0;

    for (let index = 0; index < rows.length; index++) {
      const row = rows[index];
      const errors: string[] = [];

      if (moduleName === 'properties') {
        const name = row['Property Name']?.trim();
        const code = row['Property Code (3-4 chars)']?.trim().toUpperCase();
        const address = row['Address']?.trim();

        if (!name) errors.push('Property Name is required');
        if (!code || code.length < 2 || code.length > 5) errors.push('Property Code must be 2-5 characters');
        if (!address) errors.push('Address is required');

        if (code) {
          const existing = await prisma.property.findUnique({
            where: { ownerId_code: { ownerId, code } },
          });
          if (existing) errors.push(`Property code "${code}" already exists in your account`);
        }
      } else if (moduleName === 'units') {
        const propCode = row['Property Code']?.trim().toUpperCase();
        const label = row['Unit Label']?.trim();
        const rent = parseFloat(row['Fixed Monthly Rent (INR)'] || '0');

        if (!propCode) errors.push('Property Code is required');
        if (!label) errors.push('Unit Label is required');

        const property = await prisma.property.findUnique({
          where: { ownerId_code: { ownerId, code: propCode } },
        });
        if (!property) errors.push(`Property code "${propCode}" not found`);
      } else if (moduleName === 'rent_payments') {
        const unitId = row['Unit ID']?.trim();
        const amount = parseFloat(row['Amount Received (INR)'] || '0');

        if (!unitId) errors.push('Unit ID is required');
        if (isNaN(amount) || amount <= 0) errors.push('Valid positive amount is required');

        const unit = await prisma.unit.findFirst({
          where: { unitId, ownerId, deletedAt: null },
        });
        if (!unit) errors.push(`Unit ID "${unitId}" does not exist in your account`);
      }

      if (errors.length > 0) errorCount++;
      else validCount++;

      previewRows.push({
        rowIndex: index + 1,
        data: row,
        errors,
        isValid: errors.length === 0,
      });
    }

    return {
      totalRows: rows.length,
      validCount,
      errorCount,
      previewRows,
    };
  }

  async commitCsvUpload(ownerId: string, moduleName: string, csvContent: string, enteredBy: string) {
    const validation = await this.validateCsvUpload(ownerId, moduleName, csvContent);
    if (validation.errorCount > 0) {
      throw new Error(`Cannot commit: ${validation.errorCount} row(s) have validation errors.`);
    }

    let imported = 0;
    for (const item of validation.previewRows) {
      const row = item.data;
      if (moduleName === 'properties') {
        const name = row['Property Name']?.trim();
        const code = row['Property Code (3-4 chars)']?.trim().toUpperCase();
        const address = row['Address']?.trim();
        const notes = row['Notes']?.trim();
        if (name && code && address) {
          await prisma.property.create({
            data: { ownerId, name, code, address, notes: notes || null },
          });
          imported++;
        }
      } else if (moduleName === 'units') {
        const propCode = row['Property Code']?.trim().toUpperCase();
        const property = await prisma.property.findUnique({
          where: { ownerId_code: { ownerId, code: propCode } },
        });
        if (property) {
          const count = await prisma.unit.count({ where: { propertyId: property.id } });
          const unitId = `OD-${property.code}-${(count + 1).toString().padStart(3, '0')}`;
          const rentPaise = Math.round(parseFloat(row['Fixed Monthly Rent (INR)'] || '0') * 100);
          const advPaise = Math.round(parseFloat(row['Fixed Advance (INR)'] || '0') * 100);
          await prisma.unit.create({
            data: {
              ownerId,
              propertyId: property.id,
              unitId,
              label: row['Unit Label']?.trim() || unitId,
              unitType: (row['Unit Type (RESIDENTIAL/COMMERCIAL)']?.trim() as UnitType) || UnitType.RESIDENTIAL,
              incomeType: (row['Income Type (RENT/LEASE/SELF_OCCUPIED)']?.trim() as IncomeType) || IncomeType.RENT,
              fixedRent: rentPaise,
              fixedAdvance: advPaise,
              waterApplicable: (row['Water Applicable (YES/NO)'] || 'YES').toUpperCase() !== 'NO',
              waterRatePaise: parseInt(row['Water Rate (Paise per unit)'] || '25', 10),
              dueDay: parseInt(row['Rent Due Day (1-31)'] || '5', 10),
              electricityDueDay: parseInt(row['Electricity Due Day (1-31)'] || '10', 10),
              status: UnitStatus.VACANT,
            },
          });
          imported++;
        }
      } else if (moduleName === 'expenses') {
        const propCode = row['Property Code']?.trim().toUpperCase();
        const property = await prisma.property.findUnique({
          where: { ownerId_code: { ownerId, code: propCode } },
        });
        if (property) {
          const unitCode = row['Unit ID (optional)']?.trim();
          const unit = unitCode
            ? await prisma.unit.findFirst({ where: { unitId: unitCode, ownerId, deletedAt: null } })
            : null;
          await prisma.expense.create({
            data: {
              ownerId,
              propertyId: property.id,
              unitId: unit?.id || null,
              category: row['Category']?.trim() || 'Other',
              description: row['Description']?.trim() || 'Imported expense',
              amountPaise: Math.round(parseFloat(row['Amount (INR)'] || '0') * 100),
              date: new Date(row['Date (YYYY-MM-DD)'] || new Date()),
              paidBy: row['Paid By (OWNER/TENANT)']?.toUpperCase() === 'TENANT' ? 'TENANT' : 'OWNER',
            },
          });
          imported++;
        }
      }
    }

    await auditService.log({
      userId: ownerId,
      source: ActionSource.IMPORT,
      action: 'COMMIT_IMPORT',
      entity: moduleName,
      after: { imported, enteredBy },
    });

    return { imported, totalRows: validation.totalRows };
  }
}

export const importExportService = new ImportExportService();
