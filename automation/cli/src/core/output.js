export function stringifyJson(value, pretty = true) {
  return JSON.stringify(value, null, pretty ? 2 : 0);
}

export function writeJson(value, stream = process.stdout, pretty = true) {
  stream.write(`${stringifyJson(value, pretty)}\n`);
}

export function formatTable(headers, rows, options = {}) {
  const maximumWidth = options.maximumWidth ?? 60;
  const values = rows.map((row) => headers.map((_, index) => String(row[index] ?? '')));
  const widths = headers.map((header, index) => Math.min(
    maximumWidth,
    Math.max(String(header).length, ...values.map((row) => row[index].length)),
  ));
  const formatRow = (row) => row.map((value, index) =>
    String(value ?? '').slice(0, widths[index]).padEnd(widths[index])).join(' | ');
  const separator = widths.map((width) => '-'.repeat(width)).join('-+-');
  return [formatRow(headers), separator, ...values.map(formatRow)].join('\n');
}
