import { subsidy, type Credit, type Derived, type MinerId } from "@/lib/protocol";

/** Bench scripts. Bech32 charset only. Not mainnet keys. */
export const ADDRESSES: Record<MinerId, string> = {
  you: "kaspa:qypqheavypay00000000000000000000000000000000000000",
  north: "kaspa:qpz3n4thpay00000000000000000000000000000000000000",
  east: "kaspa:qpea57pay00000000000000000000000000000000000000000",
  west: "kaspa:qpwe57pay00000000000000000000000000000000000000000",
};

export type Spend = {
  id: string;
  to: MinerId;
  amount: number;
};

export function roundKas(value: number): number {
  return Math.round(value * 10000) / 10000;
}

export function spentTotal(spends: Spend[]): number {
  return roundKas(spends.reduce((sum, spend) => sum + spend.amount, 0));
}

export function spendable(earned: number, spends: Spend[]): number {
  return roundKas(earned - spentTotal(spends));
}

export function pendingYou(derived: Derived): number {
  const paid = new Set(
    derived.credits.filter((credit) => credit.reason === "blue").map((credit) => credit.blockId),
  );
  let sum = 0;
  for (const view of derived.views) {
    if (view.miner !== "you") continue;
    if (derived.color.get(view.id) === "red") continue;
    if (paid.has(view.id)) continue;
    sum += subsidy(view.n);
  }
  return roundKas(sum);
}

export function yourCredits(credits: Credit[]): Credit[] {
  return credits.filter((credit) => credit.miner === "you");
}

export function parseAmount(raw: string): number | null {
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) return null;
  const rounded = roundKas(value);
  if (rounded <= 0) return null;
  return rounded;
}
