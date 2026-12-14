import { createHash, createHmac, randomBytes, randomInt } from 'node:crypto';
import * as argon2 from 'argon2';

export const passwordOptions = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
};
export const token = () => randomBytes(32).toString('base64url');
export const digest = (value: string) => createHash('sha256').update(value).digest();
export const otp = () => randomInt(0, 1000000).toString().padStart(6, '0');
export function mac(secret: string, purpose: string, value: string) {
  return createHmac('sha256', Buffer.from(secret, 'hex'))
    .update(purpose)
    .update('\0')
    .update(value)
    .digest();
}
