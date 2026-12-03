// All settlement math uses integer USD cents. Processor fees are separate.
export const networkFeePercent = 10;

export function revenueSplit(grossCents, network) {
  if (!Number.isSafeInteger(grossCents) || grossCents < 0) throw new Error('Invalid gross amount.');
  const platformCents = network ? Math.round(grossCents * networkFeePercent / 100) : 0;
  return { platformCents, maintainerCents: grossCents - platformCents };
}
