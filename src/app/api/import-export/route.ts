import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { importExportService } from '@/server/services/import-export.service';
import ExcelJS from 'exceljs';
import Papa from 'papaparse';

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { id?: string; accessStatus?: string };

  if (!user?.id || user.accessStatus !== 'APPROVED') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const sampleModule = searchParams.get('sample');

  if (sampleModule) {
    const csvContent = importExportService.generateSampleCsvContent(sampleModule);
    const sampleDef = importExportService.getSampleCsv(sampleModule);

    const headers = new Headers();
    headers.set('Content-Type', 'text/csv; charset=utf-8');
    headers.set('Content-Disposition', `attachment; filename="${sampleDef.filename}"`);

    return new NextResponse(csvContent, { headers });
  }

  return NextResponse.json({ message: 'Import/Export Center' });
}

async function xlsxToCsv(xlsxBase64: string): Promise<string> {
  const buf = Buffer.from(xlsxBase64, 'base64');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as any);
  const sheet = wb.worksheets[0];
  if (!sheet) return '';
  const rows: string[][] = [];
  sheet.eachRow((row) => {
    const vals = (row.values as any[]).slice(1).map((v) => (v == null ? '' : String(v)));
    rows.push(vals);
  });
  return Papa.unparse(rows);
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { id?: string; name?: string; accessStatus?: string };

  if (!user?.id || user.accessStatus !== 'APPROVED') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  try {
    const body = await req.json();
    const { moduleName, csvContent, xlsxBase64, action } = body;
    const effectiveCsv = xlsxBase64 ? await xlsxToCsv(xlsxBase64) : csvContent;

    if (action === 'validate') {
      const preview = await importExportService.validateCsvUpload(user.id, moduleName, effectiveCsv);
      return NextResponse.json({ ...preview, normalizedCsv: effectiveCsv });
    }

    if (action === 'commit') {
      const result = await importExportService.commitCsvUpload(
        user.id,
        moduleName,
        effectiveCsv,
        user.name || 'Owner'
      );
      return NextResponse.json({ success: true, ...result });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error: any) {
    console.error('[API Import Error]:', error);
    return NextResponse.json({ error: error.message || 'Import operation failed' }, { status: 400 });
  }
}
