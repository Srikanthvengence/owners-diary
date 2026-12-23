import { createPdfBuffer } from './index';
import type { TDocumentDefinitions } from 'pdfmake/interfaces';

export interface ModuleExportPdfParams {
  moduleTitle: string;
  ownerName: string;
  periodLabel?: string;
  generatedDate: string;
  columns: string[];
  columnWidths: string[];
  rows: string[][];
  summaryNotes?: string[];
}

export async function generateModuleExportPdf(params: ModuleExportPdfParams): Promise<Buffer> {
  const docDefinition: any = {
    pageSize: 'A4',
    pageOrientation: params.columns.length > 5 ? 'landscape' : 'portrait',
    pageMargins: [30, 36, 30, 36],
    content: [
      // Branded Header
      {
        columns: [
          {
            width: '*',
            stack: [
              { text: "BLACK DOG'S", fontSize: 9, bold: true, color: '#C8A56A', characterSpacing: 1.5 },
              { text: 'OWNERS DIARY', fontSize: 16, bold: true, color: '#171719' },
              { text: 'True to Reality. Loyal to Your Finances.', fontSize: 7.5, italics: true, color: '#666666' },
            ],
          },
          {
            width: 'auto',
            stack: [
              { text: params.moduleTitle.toUpperCase(), fontSize: 12, bold: true, color: '#C8A56A', alignment: 'right' },
              { text: `Owner: ${params.ownerName}`, fontSize: 8, color: '#444444', alignment: 'right', margin: [0, 2, 0, 0] },
              { text: `Generated: ${params.generatedDate}`, fontSize: 8, color: '#666666', alignment: 'right' },
              params.periodLabel
                ? { text: `Period: ${params.periodLabel}`, fontSize: 8, bold: true, color: '#171719', alignment: 'right' }
                : { text: '' },
            ],
          },
        ],
      },
      { canvas: [{ type: 'line', x1: 0, y1: 8, x2: params.columns.length > 5 ? 782 : 535, y2: 8, lineWidth: 1.5, lineColor: '#C8A56A' }] },
      { text: '', margin: [0, 10, 0, 0] },

      // Main Table
      {
        table: {
          headerRows: 1,
          widths: params.columnWidths,
          body: [
            params.columns.map((col) => ({
              text: col.toUpperCase(),
              style: 'tableHeader',
            })),
            ...params.rows.map((row) =>
              row.map((cell) => ({
                text: cell,
                fontSize: 8,
                color: '#242428',
              }))
            ),
          ],
        },
        layout: {
          hLineWidth: (i: number, node: any) => (i === 0 || i === 1 || i === node.table.body.length ? 1 : 0.5),
          vLineWidth: () => 0,
          hLineColor: (i: number) => (i === 1 ? '#C8A56A' : '#E5E7EB'),
          paddingTop: () => 5,
          paddingBottom: () => 5,
        },
      },
    ],
    styles: {
      tableHeader: {
        fontSize: 7.5,
        bold: true,
        color: '#C8A56A',
        fillColor: '#F5F0E6',
      },
    },
  };

  return createPdfBuffer(docDefinition);
}
