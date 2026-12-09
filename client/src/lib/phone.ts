export function normalizeSaudiMobile(value: unknown): string {
  let digits = String(value ?? "").replace(/\D/g, "");
  if (digits.startsWith("00966")) digits = digits.slice(5);
  else if (digits.startsWith("966")) digits = digits.slice(3);
  if (digits.startsWith("0")) digits = digits.slice(1);
  return digits;
}

export function isValidSaudiMobile(value: unknown): boolean {
  return /^5\d{8}$/.test(normalizeSaudiMobile(value));
}
