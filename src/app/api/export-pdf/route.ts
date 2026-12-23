import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { generateSettlementPdf } from '@/lib/pdf/settlement';
import { generateModuleExportPdf } from '@/lib/pdf/module-export';
import { settlementService } from '@/server/services/settlement.service';
import { formatPaise } from '@/lib/currency';
import { formatDateIST } from '@/lib/date';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { id?: string; name?: string; accessStatus?: string };

  if (!user?.id || user.accessStatus !== 'APPROVED') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const type = searchParams.get('type');
  const unitId = searchParams.get('unitId');

  try {
    // 1. Settlement PDF
    if (type === 'settlement' && unitId) {
      const draft = await settlementService.calculateSettlement(user.id, unitId);
      const unit = draft.unit as any;
      const tenancy = draft.tenancy as any;
      const tenant = draft.tenant as any;

      const pdfBuffer = await generateSettlementPdf({
        ownerName: user.name || 'Owner',
        propertyName: unit.property.name,
        unitCode: unit.unitId,
        unitLabel: unit.label,
        tenantName: tenant.name,
        tenantPhone: tenant.phone,
        startDate: formatDateIST(tenancy.startDate),
        endDate: formatDateIST(new Date()),
        lineItems: draft.lineItems,
        totalAdvancePaise: draft.totalAdvanceReceived,
        totalDeductionsPaise: draft.totalDeductions,
        finalAmountPaise: draft.finalAmount,
        isPayableToTenant: draft.isPayableToTenant,
        finalizedAt: formatDateIST(new Date()),
      });

      const headers = new Headers();
      headers.set('Content-Type', 'application/pdf');
      headers.set('Content-Disposition', `attachment; filename="Settlement_${unit.unitId}.pdf"`);
      return new NextResponse(new Uint8Array(pdfBuffer), { headers });
    }

    // 2. Generic Module PDF Export (e.g. rent, properties, expenses, vacancies)
    if (type === 'properties') {
      const properties = await prisma.property.findMany({
        where: { ownerId: user.id, deletedAt: null },
        include: {
          units: {
            where: { deletedAt: null },
            include: { tenancies: { where: { status: 'ACTIVE' }, include: { tenant: true } } },
          },
        },
      });

      const columns = ['Property Name', 'Code', 'Unit ID', 'Label', 'Type', 'Status', 'Tenant'];
      const rows = [];
      for (const p of properties) {
        for (const u of p.units) {
          const tenant = u.tenancies[0]?.tenant?.name || '-';
          rows.push([p.name, p.code, u.unitId, u.label, u.unitType, u.status, tenant]);
        }
      }

      const pdfBuffer = await generateModuleExportPdf({
        moduleTitle: 'Properties & Units Register',
        ownerName: user.name || 'Owner',
        generatedDate: formatDateIST(new Date()),
        columns,
        columnWidths: ['20%', '10%', '15%', '15%', '15%', '10%', '15%'],
        rows,
      });

      const headers = new Headers();
      headers.set('Content-Type', 'application/pdf');
      headers.set('Content-Disposition', `attachment; filename="Properties_Register.pdf"`);
      return new NextResponse(new Uint8Array(pdfBuffer), { headers });
    }

    return NextResponse.json({ error: 'Unsupported export type' }, { status: 400 });
  } catch (error: any) {
    console.error('[API PDF Export Error]:', error);
    return NextResponse.json({ error: error.message || 'Failed to generate PDF' }, { status: 500 });
  }
}
