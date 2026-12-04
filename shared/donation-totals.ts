export type DonationTotalsInput = {
  historicalTotal: number | string | null | undefined;
  confirmedTotal: number | string | null | undefined;
  confirmedAfterBaseline?: number | string | null;
  hasBaselineAt: boolean;
};

export type DonationTotals = {
  totalDonations: number;
  historicalDonationTotal: number;
  donationsSinceBaseline: number;
  confirmedDonationTotal: number;
};

function nonNegativeAmount(value: number | string | null | undefined): number {
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

export function calculateDonationTotals(input: DonationTotalsInput): DonationTotals {
  const historicalDonationTotal = nonNegativeAmount(input.historicalTotal);
  const confirmedDonationTotal = nonNegativeAmount(input.confirmedTotal);
  const donationsSinceBaseline = input.hasBaselineAt
    ? nonNegativeAmount(input.confirmedAfterBaseline)
    : Math.max(0, confirmedDonationTotal - historicalDonationTotal);

  return {
    totalDonations: input.hasBaselineAt
      ? historicalDonationTotal + donationsSinceBaseline
      : Math.max(historicalDonationTotal, confirmedDonationTotal),
    historicalDonationTotal,
    donationsSinceBaseline,
    confirmedDonationTotal,
  };
}
