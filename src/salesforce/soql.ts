// Los valores de SOQL provienen de parámetros validados y se escapan como literales.
export function soqlLiteral(value: string): string {
  return (
    "'" +
    value
      .replace(/\\/g, '\\\\')
      .replace(/'/g, "\\'")
      .replace(/[\r\n\t\x00-\x1f]/g, ' ') +
    "'"
  );
}

export function soqlSearch(value: string): string {
  return soqlLiteral('%' + value + '%');
}
