import { writeWorkbook } from "@/components/app/ImportExportBar";
import { ymd } from "@/lib/dashboard";

export interface StockExportRow extends Record<string, unknown> {
  "Frame No": string;
  "Engine No": string;
  Model: string;
  Variant: string;
  Colour: string;
  Status: string;
  Location: string;
  Spot: string;
  Executive: string;
  "Mfg age (days)": number | string;
  "Dispatch age (days)": number | string;
  Fitting: string;
  Condition: string;
  "Received date": string;
}

export const STOCK_COLUMNS: (keyof StockExportRow)[] = [
  "Frame No", "Engine No", "Model", "Variant", "Colour", "Status", "Location", "Spot", "Executive",
  "Mfg age (days)", "Dispatch age (days)", "Fitting", "Condition", "Received date",
];

export function downloadStockXlsx(rows: StockExportRow[]) {
  writeWorkbook(`stock-${ymd(new Date())}.xlsx`, [
    { name: "Stock", rows, header: STOCK_COLUMNS as string[] },
  ]);
}

export interface AgedStockExportRow extends Record<string, unknown> {
  "Model / Variant": string;
  Colour: string;
  "Frame No": string;
  "Dealer / Branch": string;
  Status: string;
  "MRN Date": string;
  "Mfg Age (days)": number | string;
  "Dispatch Age (days)": number | string;
  "Age (days)": number;
  Bucket: string;
}

export const AGED_STOCK_COLUMNS: (keyof AgedStockExportRow)[] = [
  "Model / Variant", "Colour", "Frame No", "Dealer / Branch", "Status",
  "MRN Date", "Mfg Age (days)", "Dispatch Age (days)", "Age (days)", "Bucket",
];

export function downloadAgedStockXlsx(rows: AgedStockExportRow[]) {
  writeWorkbook(`aged-stock-${ymd(new Date())}.xlsx`, [
    { name: "Aged Stock", rows, header: AGED_STOCK_COLUMNS as string[] },
  ]);
}

export interface TransferExportRow extends Record<string, unknown> {
  Number: string;
  Date: string;
  From: string;
  To: string;
  "Outside Dealer"?: string;
  "Frame No": string;
  "Engine No": string;
  Model: string;
  Variant: string;
  Colour: string;
  Status: string;
  Note: string;
}

export const TRANSFER_COLUMNS: (keyof TransferExportRow)[] = [
  "Number", "Date", "From", "To", "Outside Dealer", "Frame No", "Engine No", "Model", "Variant", "Colour", "Status", "Note",
];

export function downloadTransfersXlsx(rows: TransferExportRow[]) {
  writeWorkbook(`stock-transfers-${ymd(new Date())}.xlsx`, [
    { name: "Stock Transfers", rows, header: TRANSFER_COLUMNS as string[] },
  ]);
}
