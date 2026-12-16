/** Text helpers shared with the Angular app (same rules on both sides). */

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/\+/g, ' plus ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const PKR = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 0 });

/** 12345 -> "Rs 12,345" */
export function formatRs(value: number): string {
  return `Rs ${PKR.format(value)}`;
}

/** Keeps digits only and normalises +92 / 92 prefixes to the local 03XXXXXXXXX form. */
export function normalisePhone(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.startsWith('92')) {
    return `0${digits.slice(2)}`;
  }
  return digits;
}

/** 3520212345671 or 35202-1234567-1 -> 35202-1234567-1 (other input is returned trimmed). */
export function normaliseCnic(value: string): string {
  const trimmed = value.trim();
  const digits = trimmed.replace(/\D/g, '');
  return digits.length === 13 ? `${digits.slice(0, 5)}-${digits.slice(5, 12)}-${digits.slice(12)}` : trimmed;
}

/** The first word of a name ("Ali Raza Khan" -> "Ali"), for public views. */
export function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? '';
}

/** 03001234567 -> 0300*****67 (used in public responses). */
export function maskPhone(phone: string): string {
  return phone.length > 6 ? `${phone.slice(0, 4)}${'*'.repeat(phone.length - 6)}${phone.slice(-2)}` : phone;
}

export const PK_MOBILE_PATTERN = /^03\d{9}$/;
export const CNIC_PATTERN = /^\d{5}-\d{7}-\d$/;
/** At least 8 characters with a capital letter and a number (same rule as the frontend). */
export const STRONG_PASSWORD_PATTERN = /^(?=.*[A-Z])(?=.*\d).{8,}$/;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
