import { prisma } from '@/lib/prisma';
import { AdvanceKind, PaymentMode, ActionSource } from '@prisma/client';
import { auditService } from './audit.service';
import { isEditableMonth } from '@/lib/date';

export interface RecordAdvanceReceiptParams {
  ownerId: string;
  advanceRecordId: string;
  amountPaise: number;
  date?: Date;
  mode: PaymentMode;
  note?: string;
  nextDueDate?: Date; // Required if balance remains
  enteredBy: string;
  source?: ActionSource;
}

export class AdvanceService {
  /**
   * Fetches the advance/lease record for a tenancy, including receipts (owner-scoped).
   */
  async getAdvanceRecord(ownerId: string, tenancyId: string) {
    return prisma.advanceRecord.findFirst({
      where: {
        tenancyId,
        tenancy: {
          unit: { ownerId },
        },
      },
      include: {
        receipts: {
          orderBy: { date: 'asc' },
        },
        tenancy: {
          include: {
            unit: {
              include: { property: true },
            },
            tenant: true,
          },
        },
      },
    });
  }

  /**
   * Records a receipt towards an advance/lease deposit.
   * Strict 3-layer validation: receivedAmount cannot exceed fixedAmount.
   */
  async recordAdvanceReceipt(params: RecordAdvanceReceiptParams) {
    const { ownerId, advanceRecordId, amountPaise, date = new Date(), mode, note, nextDueDate, enteredBy, source } = params;

    if (!advanceRecordId) {
      throw new Error('Not found');
    }
    if (!Number.isFinite(amountPaise) || amountPaise <= 0) {
      throw new Error('Receipt amount must be greater than zero');
    }
    if (!isEditableMonth(date)) {
      throw new Error('Cannot record advance receipts older than 6 months');
    }

    return prisma.$transaction(async (tx) => {
      const record = await tx.advanceRecord.findFirst({
        where: {
          id: advanceRecordId,
          tenancy: {
            unit: { ownerId },
          },
        },
        include: {
          tenancy: {
            include: { unit: true },
          },
          receipts: true,
        },
      });

      if (!record) {
        throw new Error('Not found');
      }

      const currentTotalReceived = record.receipts.reduce((sum, r) => sum + r.amountPaise, 0);
      const remainingBalance = record.fixedAmount - currentTotalReceived;

      // 1. Cap validation (Rule 8: receivedAmount <= fixedAmount)
      if (amountPaise > remainingBalance) {
        throw new Error(
          `Amount of ₹${(amountPaise / 100).toFixed(2)} exceeds remaining deposit balance of ₹${(remainingBalance / 100).toFixed(2)}. Total received cannot exceed fixed advance.`
        );
      }

      // Create Receipt
      const receipt = await tx.receipt.create({
        data: {
          advanceRecordId: record.id,
          amountPaise,
          date,
          mode,
          note,
          enteredBy,
          source: source || ActionSource.WEB,
        },
      });

      const newTotalReceived = currentTotalReceived + amountPaise;
      const newBalance = record.fixedAmount - newTotalReceived;

      // If balance remains, require next due date
      if (newBalance > 0 && !nextDueDate && !record.nextDueDate) {
        throw new Error('Next due date is required when partial advance is received');
      }

      // Update AdvanceRecord
      const updatedRecord = await tx.advanceRecord.update({
        where: { id: record.id },
        data: {
          receivedAmount: newTotalReceived,
          balance: newBalance,
          receivedDate: date,
          mode,
          nextDueDate: newBalance > 0 ? (nextDueDate || record.nextDueDate) : null,
          notes: note || record.notes,
        },
      });

      // Audit Log
      await auditService.log({
        userId: record.tenancy.unit.ownerId,
        source: source || ActionSource.WEB,
        action: 'RECORD_ADVANCE_RECEIPT',
        entity: 'AdvanceRecord',
        entityId: record.id,
        before: { receivedAmount: currentTotalReceived, balance: record.balance },
        after: { receivedAmount: newTotalReceived, balance: newBalance },
      });

      return { receipt, updatedRecord };
    });
  }

  /**
   * Returns all advance/lease records for an owner grouped by property and unit.
   */
  async listAdvancesByOwner(ownerId: string) {
    const properties = await prisma.property.findMany({
      where: { ownerId, deletedAt: null },
      include: {
        units: {
          where: { deletedAt: null },
          include: {
            tenancies: {
              where: { status: 'ACTIVE' },
              include: {
                tenant: true,
                advanceRecords: {
                  include: { receipts: true },
                },
              },
            },
          },
        },
      },
      orderBy: { name: 'asc' },
    });

    return properties;
  }
}

export const advanceService = new AdvanceService();
