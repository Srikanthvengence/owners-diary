import { prisma } from '@/lib/prisma';
import { ActionSource } from '@prisma/client';
import { auditService } from './audit.service';

export interface IssueAssetParams {
  ownerId: string;
  unitId: string;
  assetName: string;
  quantity: number;
  notes?: string;
  enteredBy: string;
  source?: ActionSource;
}

export class AssetService {
  /**
   * Issues an asset to a unit. If asset name is new, auto-saves to owner's AssetCatalog.
   */
  async issueAsset(params: IssueAssetParams) {
    const { ownerId, unitId, assetName, quantity, notes, enteredBy, source } = params;
    const cleanName = assetName.trim();

    if (!cleanName) throw new Error('Asset name is required');
    if (quantity <= 0) throw new Error('Quantity must be at least 1');

    return prisma.$transaction(async (tx) => {
      const unit = await tx.unit.findFirst({
        where: { id: unitId, ownerId, deletedAt: null },
      });
      if (!unit) throw new Error('Not found');

      // 1. Auto-save to AssetCatalog (case-insensitive dedupe)
      const existingCatalog = await tx.assetCatalog.findFirst({
        where: { ownerId, name: { equals: cleanName, mode: 'insensitive' } },
      });
      if (!existingCatalog) {
        await tx.assetCatalog.create({
          data: { ownerId, name: cleanName },
        });
      }

      // 2. Create UnitAsset
      const asset = await tx.unitAsset.create({
        data: {
          unitId: unit.id,
          assetName: cleanName,
          quantity,
          notes: notes?.trim() || null,
        },
      });

      // 3. Audit Log
      await auditService.log({
        userId: ownerId,
        source: source || ActionSource.WEB,
        action: 'ISSUE_ASSET',
        entity: 'UnitAsset',
        entityId: asset.id,
        after: { unitId: unit.unitId, assetName: cleanName, quantity },
      });

      return asset;
    });
  }

  async updateAssetQuantity(ownerId: string, assetId: string, quantity: number, notes?: string) {
    if (!assetId) throw new Error('Not found');
    const asset = await prisma.unitAsset.findFirst({
      where: { id: assetId, unit: { ownerId } },
      include: { unit: true },
    });
    if (!asset) throw new Error('Not found');

    if (quantity <= 0) {
      // Remove asset if quantity is 0
      await prisma.unitAsset.delete({ where: { id: assetId } });
      await auditService.log({
        userId: ownerId,
        source: ActionSource.WEB,
        action: 'DELETE_ASSET',
        entity: 'UnitAsset',
        entityId: assetId,
        before: { assetName: asset.assetName, quantity: asset.quantity },
      });
      return null;
    }

    const updated = await prisma.unitAsset.update({
      where: { id: assetId },
      data: {
        quantity,
        notes: notes !== undefined ? notes : asset.notes,
      },
    });

    await auditService.log({
      userId: ownerId,
      source: ActionSource.WEB,
      action: 'UPDATE_ASSET',
      entity: 'UnitAsset',
      entityId: assetId,
      before: { quantity: asset.quantity },
      after: { quantity: updated.quantity },
    });

    return updated;
  }

  async getAssetCatalog(ownerId: string) {
    return prisma.assetCatalog.findMany({
      where: { ownerId },
      orderBy: { name: 'asc' },
    });
  }

  async listAssetsByUnit(ownerId: string, unitId: string) {
    const unit = await prisma.unit.findFirst({
      where: { id: unitId, ownerId, deletedAt: null },
      select: { id: true },
    });
    if (!unit) throw new Error('Not found');
    return prisma.unitAsset.findMany({
      where: { unitId: unit.id },
      orderBy: { issuedDate: 'desc' },
    });
  }
}

export const assetService = new AssetService();
