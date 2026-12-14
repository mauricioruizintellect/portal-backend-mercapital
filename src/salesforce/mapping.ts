// Nombres API simples de campos directos. Las relaciones requieren revisar el contrato real.
const summaryKeys = ['object', 'account', 'cut', 'amount', 'currency'] as const;
const positionKeys = [
  'object',
  'account',
  'cut',
  'name',
  'instrument',
  'category',
  'amount',
  'currency',
] as const;

function fields<K extends string>(input: unknown, keys: readonly K[]): Record<K, string> {
  if (!input || typeof input !== 'object') throw new Error('SF_MAPPING');
  const result = {} as Record<K, string>;
  for (const key of keys) {
    const value = (input as Record<string, unknown>)[key];
    if (typeof value !== 'string' || !/^[A-Za-z][A-Za-z0-9_]{0,99}$/.test(value))
      throw new Error('SF_MAPPING');
    result[key] = value;
  }
  return result;
}
export const categories = ['fixedIncome', 'equity', 'cash'] as const;
export type Category = (typeof categories)[number];

export function mapping(raw: string) {
  const data = JSON.parse(raw);
  const classes = new Map<string, Category>();
  for (const category of categories) {
    const value = data.classes?.[category];
    if (typeof value !== 'string' || !value || classes.has(value))
      throw new Error('SF_MAPPING.classes');
    classes.set(value, category);
  }
  return {
    summary: fields(data.summary, summaryKeys),
    position: fields(data.position, positionKeys),
    classes,
  };
}
