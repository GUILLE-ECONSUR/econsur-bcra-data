export type Row = Record<string, unknown>;

function csvLine(values: unknown[]) {
  return values.map(v => {
    let s = typeof v === 'number' ? String(v).replace('.', ',') : String(v ?? '');
    if (typeof v === 'string' && /^[=+@\t\r]/.test(s)) s = `'${s}`; // evita fórmulas inyectadas
    return `"${s.replace(/"/g, '""')}"`;
  }).join(';') + '\r\n';
}

function save(name: string, parts: BlobPart[]) {
  const url = URL.createObjectURL(new Blob(parts, { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** CSV para Excel en español: separador `;` y coma decimal. */
export function downloadCsv(name: string, fields: string[], rows: Row[]) {
  save(name, ['\ufeff' + csvLine(fields), ...rows.map(r => csvLine(fields.map(f => r[f])))]);
}

export async function downloadExcel(name: string, fields: string[], rows: Row[]) {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const data = [
    fields.map(f => ({ value: f, fontWeight: 'bold' as const })),
    ...rows.map(r => fields.map(f => {
      const v = r[f];
      return v === null || v === undefined ? null : typeof v === 'number' ? { value: v, type: Number } : { value: String(v), type: String };
    }))
  ];
  await writeXlsxFile(data).toFile(`${name}.xlsx`);
}
