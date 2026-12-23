import { createPdfBuffer } from './index';
import type { TDocumentDefinitions } from 'pdfmake/interfaces';
import { formatPaise } from '@/lib/currency';

export interface SettlementPdfData {
  ownerName: string;
  propertyName: string;
  unitCode: string;
  unitLabel: string;
  tenantName: string;
  tenantPhone: string;
  startDate: string;
  endDate: string;
  lineItems: Array<{
    description: string;
    amountPaise: number;
    isDeduction: boolean;
  }>;
  totalAdvancePaise: number;
  totalDeductionsPaise: number;
  finalAmountPaise: number;
  isPayableToTenant: boolean;
  finalizedAt: string;
}

export async function generateSettlementPdf(data: SettlementPdfData): Promise<Buffer> {
  const docDefinition: any = {
    pageSize: 'A4',
    pageMargins: [36, 40, 36, 40],
    content: [
      // Branded Header
      {
        columns: [
          {
            width: '*',
            stack: [
              { text: "BLACK DOG'S", fontSize: 10, bold: true, color: '#C8A56A', characterSpacing: 1.5 },
              { text: 'OWNERS DIARY', fontSize: 18, bold: true, color: '#171719', margin: [0, 2, 0, 2] },
              { text: 'True to Reality. Loyal to Your Finances.', fontSize: 8, italics: true, color: '#777777' },
            ],
          },
          {
            width: 'auto',
            stack: [
              { text: 'TENANT DISCHARGE BILL', fontSize: 12, bold: true, color: '#C8A56A', alignment: 'right' },
              { text: `Date: ${data.finalizedAt}`, fontSize: 8, color: '#555555', alignment: 'right', margin: [0, 2, 0, 0] },
              { text: `Unit: ${data.unitCode}`, fontSize: 9, bold: true, color: '#171719', alignment: 'right', margin: [0, 2, 0, 0] },
            ],
          },
        ],
      },
      { canvas: [{ type: 'line', x1: 0, y1: 10, x2: 523, y2: 10, lineWidth: 1.5, lineColor: '#C8A56A' }] },
      { text: '', margin: [0, 8, 0, 0] },

      // Tenancy & Property Meta Box
      {
        table: {
          widths: ['25%', '25%', '25%', '25%'],
          body: [
            [
              { text: 'Property:', fontSize: 8, bold: true, color: '#777777' },
              { text: data.propertyName, fontSize: 8, color: '#171719' },
              { text: 'Tenant Name:', fontSize: 8, bold: true, color: '#777777' },
              { text: data.tenantName, fontSize: 8, bold: true, color: '#171719' },
            ],
            [
              { text: 'Unit Ref:', fontSize: 8, bold: true, color: '#777777' },
              { text: `${data.unitCode} (${data.unitLabel})`, fontSize: 8, color: '#171719' },
              { text: 'Contact:', fontSize: 8, bold: true, color: '#777777' },
              { text: data.tenantPhone, fontSize: 8, color: '#171719' },
            ],
            [
              { text: 'Tenancy Period:', fontSize: 8, bold: true, color: '#777777' },
              { text: `${data.startDate} to ${data.endDate}`, fontSize: 8, color: '#171719', colSpan: 3 },
              {},
              {},
            ],
          ],
        },
        layout: 'noBorders',
        margin: [0, 0, 0, 15],
      },

      // Particulars / Itemized Table
      {
        table: {
          headerRows: 1,
          widths: ['10%', '65%', '25%'],
          body: [
            [
              { text: '#', style: 'tableHeader' },
              { text: 'PARTICULARS / ACCOUNT DESCRIPTION', style: 'tableHeader' },
              { text: 'AMOUNT (₹)', style: 'tableHeader', alignment: 'right' },
            ],
            ...data.lineItems.map((item, idx) => [
              { text: (idx + 1).toString(), fontSize: 9, color: '#555555' },
              {
                text: item.description,
                fontSize: 9,
                bold: !item.isDeduction,
                color: item.isDeduction ? '#333333' : '#171719',
              },
              {
                text: `${item.isDeduction ? '- ' : ''}${formatPaise(item.amountPaise)}`,
                fontSize: 9,
                alignment: 'right',
                bold: !item.isDeduction,
                color: item.isDeduction ? '#C74646' : '#21865B',
              },
            ]),
          ],
        },
        layout: {
          hLineWidth: (i: number, node: any) => (i === 0 || i === 1 || i === node.table.body.length ? 1 : 0.5),
          vLineWidth: () => 0,
          hLineColor: (i: number) => (i === 1 ? '#C8A56A' : '#E5E7EB'),
          paddingTop: () => 6,
          paddingBottom: () => 6,
        },
      },
      { text: '', margin: [0, 10, 0, 0] },

      // Totals & Settlement Outcome Box
      {
        columns: [
          { width: '*', text: '' },
          {
            width: 240,
            table: {
              widths: ['60%', '40%'],
              body: [
                [
                  { text: 'Total Deposit Received:', fontSize: 8, color: '#555555' },
                  { text: formatPaise(data.totalAdvancePaise), fontSize: 8, alignment: 'right', bold: true },
                ],
                [
                  { text: 'Total Deductions:', fontSize: 8, color: '#C74646' },
                  { text: `- ${formatPaise(data.totalDeductionsPaise)}`, fontSize: 8, alignment: 'right', color: '#C74646' },
                ],
                [
                  {
                    text: data.isPayableToTenant ? 'NET PAYABLE TO TENANT:' : 'NET PAYABLE BY TENANT:',
                    fontSize: 10,
                    bold: true,
                    color: data.isPayableToTenant ? '#21865B' : '#C74646',
                  },
                  {
                    text: formatPaise(Math.abs(data.finalAmountPaise)),
                    fontSize: 11,
                    bold: true,
                    alignment: 'right',
                    color: data.isPayableToTenant ? '#21865B' : '#C74646',
                  },
                ],
              ],
            },
            layout: 'noBorders',
          },
        ],
      },

      // Signature Block
      { text: '', margin: [0, 35, 0, 0] },
      {
        columns: [
          {
            width: 200,
            stack: [
              { text: '_______________________________', color: '#CCCCCC' },
              { text: 'Tenant Signature & Acknowledgment', fontSize: 8, color: '#777777', margin: [0, 4, 0, 0] },
              { text: data.tenantName, fontSize: 8, bold: true, color: '#171719' },
            ],
          },
          { width: '*', text: '' },
          {
            width: 200,
            stack: [
              { text: '_______________________________', color: '#CCCCCC', alignment: 'right' },
              { text: 'Property Owner / Manager Signature', fontSize: 8, color: '#777777', alignment: 'right', margin: [0, 4, 0, 0] },
              { text: data.ownerName, fontSize: 8, bold: true, color: '#171719', alignment: 'right' },
            ],
          },
        ],
      },
    ],
    styles: {
      tableHeader: {
        fontSize: 8,
        bold: true,
        color: '#C8A56A',
        fillColor: '#F5F0E6',
      },
    },
  };

  return createPdfBuffer(docDefinition);
}
