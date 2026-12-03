"use server";

import { TableOfficialRecord, DEFAULT_TABLE_OFFICIALS } from "@/lib/officials";

export async function getTableOfficials(): Promise<TableOfficialRecord[]> {
  // Use the authoritative updated official PJ Meja roster (Meja 1 - 6)
  return DEFAULT_TABLE_OFFICIALS;
}
