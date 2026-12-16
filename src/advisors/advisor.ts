import { isEmail } from 'class-validator';
import { unavailable } from '../salesforce/transport';

export function advisorEmail(value: string): string {
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !isEmail(email)) throw new Error('INVALID_ADVISOR_EMAIL');
  return email;
}
export abstract class AdvisorOwnerSource {
  abstract email(account: string): Promise<string | null>;
}
export function ownerEmail(value: unknown): string | null {
  if (value === null) return null;
  try {
    if (typeof value !== 'string') throw Error();
    return advisorEmail(value);
  } catch {
    throw unavailable();
  }
}
