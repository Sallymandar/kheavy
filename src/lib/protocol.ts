export type MinerId = "you" | "north" | "east" | "west";

export const MINERS: Record<MinerId, { name: string; mark: string }> = {
  you: { name: "You", mark: "Y" },
  north: { name: "North", mark: "N" },
  east: { name: "East", mark: "E" },
  west: { name: "West", mark: "W" },
};

export const LANES: MinerId[] = ["you", "north", "east", "west"];

export type RawBlock = {
  id: string;
  n: number;
  miner: MinerId;
  parents: string[];
  wave: number;
};

export type MergeEntry = {
  id: string;
  anticone: number;
  /** Blue blocks sitting beside this one when it was scored. */
  against: string[];
  blue: boolean;
};

export type ViewBlock = RawBlock & {
  hash: string;
  selectedParent: string | null;
  blueScore: number;
  mergeset: MergeEntry[];
};

export type Color = "blue" | "red" | "tip";

export type Credit = {
  blockId: string;
  miner: MinerId;
  amount: number;
  reason: "blue" | "red";
  paidBy: string;
};

export type Derived = {
  views: ViewBlock[];
  byId: Map<string, ViewBlock>;
  color: Map<string, Color>;
  chain: string[];
  credits: Credit[];
  tipId: string;
};

export type StepEvent = {
  id: string;
  n: number;
  miner: MinerId;
  parents: string[];
  color: Color;
  wave: number;
};

const MAX_BLOCKS = 48;
const MAX_PARENTS = 3;

export function blockHash(n: number): string {
  return n.toString(16).padStart(8, "0");
}

export function subsidy(index: number): number {
  const raw = 1.84 * Math.pow(0.5, index / 24);
  return Math.round(raw * 10000) / 10000;
}

function historyOf(raw: RawBlock[], byId: Map<string, RawBlock>): Map<string, Set<string>> {
  const history = new Map<string, Set<string>>();
  for (const block of raw) {
    const set = new Set<string>([block.id]);
    for (const parent of block.parents) {
      const older = history.get(parent);
      if (!older) continue;
      for (const id of older) set.add(id);
    }
    history.set(block.id, set);
  }
  void byId;
  return history;
}

export function derive(raw: RawBlock[], k: number): Derived {
  const views: ViewBlock[] = [];
  const byId = new Map<string, ViewBlock>();
  const history = historyOf(raw, new Map(raw.map((b) => [b.id, b])));
  const blueSet = new Map<string, Set<string>>();

  for (const block of raw) {
    const hash = blockHash(block.n);
    if (block.parents.length === 0) {
      blueSet.set(block.id, new Set([block.id]));
      const view: ViewBlock = {
        ...block,
        hash,
        selectedParent: null,
        blueScore: 1,
        mergeset: [],
      };
      views.push(view);
      byId.set(block.id, view);
      continue;
    }

    let selected = byId.get(block.parents[0])!;
    for (const pid of block.parents) {
      const parent = byId.get(pid)!;
      if (
        parent.blueScore > selected.blueScore ||
        (parent.blueScore === selected.blueScore && parent.hash < selected.hash)
      ) {
        selected = parent;
      }
    }

    const hist = history.get(block.id)!;
    const spHist = history.get(selected.id)!;
    const mergesetIds: string[] = [];
    for (const id of hist) {
      if (id !== block.id && !spHist.has(id)) mergesetIds.push(id);
    }
    mergesetIds.sort((a, b) => {
      const va = byId.get(a)!;
      const vb = byId.get(b)!;
      if (va.blueScore !== vb.blueScore) return va.blueScore - vb.blueScore;
      return va.hash < vb.hash ? -1 : va.hash > vb.hash ? 1 : 0;
    });

    const blues = new Set(blueSet.get(selected.id)!);
    const mergeset: MergeEntry[] = [];
    for (const id of mergesetIds) {
      const cHist = history.get(id)!;
      const against: string[] = [];
      for (const blueId of blues) {
        if (cHist.has(blueId)) continue;
        if (history.get(blueId)!.has(id)) continue;
        against.push(blueId);
      }
      const anticone = against.length;
      const blue = anticone <= k;
      if (blue) blues.add(id);
      mergeset.push({ id, anticone, against, blue });
    }
    blues.add(block.id);
    blueSet.set(block.id, blues);
    const view: ViewBlock = {
      ...block,
      hash,
      selectedParent: selected.id,
      blueScore: blues.size,
      mergeset,
    };
    views.push(view);
    byId.set(block.id, view);
  }

  let tip = views[0];
  for (const view of views) {
    if (
      view.blueScore > tip.blueScore ||
      (view.blueScore === tip.blueScore && view.hash < tip.hash)
    ) {
      tip = view;
    }
  }

  const chainRev: string[] = [];
  const seen = new Set<string>();
  let cursor: ViewBlock | undefined = tip;
  while (cursor && !seen.has(cursor.id)) {
    seen.add(cursor.id);
    chainRev.push(cursor.id);
    cursor = cursor.selectedParent ? byId.get(cursor.selectedParent) : undefined;
  }
  const chain = chainRev.slice().reverse();
  const chainSet = new Set(chain);

  const color = new Map<string, Color>();
  for (const view of views) color.set(view.id, "tip");
  for (const id of chain) {
    color.set(id, "blue");
    const view = byId.get(id)!;
    for (const entry of view.mergeset) {
      if (chainSet.has(entry.id)) continue;
      color.set(entry.id, entry.blue ? "blue" : "red");
    }
  }

  const credits: Credit[] = [];
  for (const id of chain) {
    const view = byId.get(id)!;
    if (!view.selectedParent) continue;
    const payBlues = [
      view.selectedParent,
      ...view.mergeset.filter((e) => e.blue).map((e) => e.id),
    ];
    for (const blueId of payBlues) {
      const target = byId.get(blueId)!;
      credits.push({
        blockId: blueId,
        miner: target.miner,
        amount: subsidy(target.n),
        reason: "blue",
        paidBy: view.id,
      });
    }
    const reds = view.mergeset.filter((e) => !e.blue);
    if (reds.length) {
      const amount =
        Math.round(reds.reduce((sum, e) => sum + subsidy(byId.get(e.id)!.n), 0) * 10000) /
        10000;
      credits.push({
        blockId: view.id,
        miner: view.miner,
        amount,
        reason: "red",
        paidBy: view.id,
      });
    }
  }

  return { views, byId, color, chain, credits, tipId: tip.id };
}

export function opening(): RawBlock[] {
  return [
    { id: "g", n: 0, miner: "east", parents: [], wave: 0 },
    { id: "a", n: 1, miner: "you", parents: ["g"], wave: 1 },
    { id: "b", n: 2, miner: "north", parents: ["g"], wave: 1 },
    { id: "c", n: 3, miner: "east", parents: ["a", "b"], wave: 2 },
    { id: "d", n: 4, miner: "you", parents: ["c"], wave: 3 },
    { id: "e", n: 5, miner: "west", parents: ["a"], wave: 4 },
    { id: "f", n: 6, miner: "north", parents: ["d", "e"], wave: 5 },
  ];
}

function pickMiner(share: number): MinerId {
  const roll = Math.random() * 100;
  if (roll < share) return "you";
  const rest = ["north", "east", "west"] as const;
  const span = Math.max(1, 100 - share);
  const idx = Math.min(2, Math.floor(((roll - share) / span) * 3));
  return rest[Math.max(0, idx)];
}

function tipsOf(raw: RawBlock[]): RawBlock[] {
  const hasChild = new Set<string>();
  for (const block of raw) for (const parent of block.parents) hasChild.add(parent);
  return raw.filter((block) => !hasChild.has(block.id));
}

export function stepNetwork(
  raw: RawBlock[],
  k: number,
  share: number,
  seq: number,
): { raw: RawBlock[]; seq: number; events: StepEvent[] } | null {
  if (raw.length >= MAX_BLOCKS) return null;
  const derived = derive(raw, k);
  const tips = tipsOf(raw)
    .map((block) => derived.byId.get(block.id)!)
    .sort((a, b) => b.blueScore - a.blueScore || (a.hash < b.hash ? -1 : 1));
  const parents = tips.slice(0, MAX_PARENTS).map((block) => block.id);
  const wave = raw.reduce((max, block) => Math.max(max, block.wave), 0) + 1;
  const next = raw.slice();
  const miners = [pickMiner(share)];
  if (next.length + 1 < MAX_BLOCKS && Math.random() < 0.72) {
    let other = pickMiner(share);
    if (other === miners[0]) {
      other = miners[0] === "you" ? "north" : "you";
    }
    miners.push(other);
  }
  const added: RawBlock[] = [];
  let n = seq;
  for (const miner of miners) {
    const block: RawBlock = { id: `b${n}`, n, miner, parents, wave };
    next.push(block);
    added.push(block);
    n++;
  }
  const after = derive(next, k);
  const events: StepEvent[] = added.map((block) => ({
    id: block.id,
    n: block.n,
    miner: block.miner,
    parents: block.parents,
    color: after.color.get(block.id) ?? "tip",
    wave: block.wave,
  }));
  return { raw: next, seq: n, events };
}

export function publishLate(
  raw: RawBlock[],
  k: number,
  seq: number,
): { raw: RawBlock[]; seq: number; events: StepEvent[] } | null {
  if (raw.length >= MAX_BLOCKS - 1) return null;
  const derived = derive(raw, k);
  const maxWave = raw.reduce((max, block) => Math.max(max, block.wave), 0);
  const anchor =
    raw.find((block) => block.wave === Math.max(0, maxWave - 4)) ?? raw[0];
  const tips = tipsOf(raw)
    .map((block) => derived.byId.get(block.id)!)
    .sort((a, b) => b.blueScore - a.blueScore || (a.hash < b.hash ? -1 : 1));
  const best = tips[0]?.id ?? raw[0].id;
  const late: RawBlock = {
    id: `b${seq}`,
    n: seq,
    miner: "you",
    parents: [anchor.id],
    wave: maxWave + 1,
  };
  const merger: RawBlock = {
    id: `b${seq + 1}`,
    n: seq + 1,
    miner: "east",
    parents: best === late.id ? [late.id] : [best, late.id],
    wave: maxWave + 2,
  };
  const next = raw.concat(late, merger);
  const after = derive(next, k);
  const events: StepEvent[] = [late, merger].map((block) => ({
    id: block.id,
    n: block.n,
    miner: block.miner,
    parents: block.parents,
    color: after.color.get(block.id) ?? "tip",
    wave: block.wave,
  }));
  return { raw: next, seq: seq + 2, events };
}

export function totals(derived: Derived): Record<
  MinerId,
  { kas: number; blue: number; red: number; unpaid: number }
> {
  const rows: Record<MinerId, { kas: number; blue: number; red: number; unpaid: number }> = {
    you: { kas: 0, blue: 0, red: 0, unpaid: 0 },
    north: { kas: 0, blue: 0, red: 0, unpaid: 0 },
    east: { kas: 0, blue: 0, red: 0, unpaid: 0 },
    west: { kas: 0, blue: 0, red: 0, unpaid: 0 },
  };
  const paid = new Set<string>();
  for (const credit of derived.credits) {
    rows[credit.miner].kas = Math.round((rows[credit.miner].kas + credit.amount) * 10000) / 10000;
    if (credit.reason === "blue") {
      rows[credit.miner].blue++;
      paid.add(credit.blockId);
    }
  }
  for (const view of derived.views) {
    const color = derived.color.get(view.id);
    if (color === "red") rows[view.miner].red++;
    if (!paid.has(view.id) && color !== "red") rows[view.miner].unpaid++;
  }
  return rows;
}

export function chainMerge(id: string, derived: Derived): { entry: MergeEntry; by: string } | undefined {
  for (const chainId of derived.chain) {
    const entry = derived.byId.get(chainId)?.mergeset.find((item) => item.id === id);
    if (entry) return { entry, by: chainId };
  }
  return undefined;
}

export function explain(id: string, derived: Derived, k: number): string {
  const view = derived.byId.get(id);
  if (!view) return "";
  const color = derived.color.get(id);
  const paid = derived.credits.find((c) => c.reason === "blue" && c.blockId === id);
  if (color === "red") {
    const found = chainMerge(id, derived);
    const entry = found?.entry;
    const merger = found ? derived.byId.get(found.by) : undefined;
    const who = merger ? MINERS[merger.miner].name : "the merger";
    const listed = entry?.against.length ? entry.against.join(", ") : "those blues";
    return `${MINERS[view.miner].name} pointed ${view.id} at ${view.parents.join(", ")}, missing the blocks mined beside it. ${listed} sat in its anticone${entry ? ` (${entry.anticone})` : ""}, and k is ${k}, so the chain colored it red. ${MINERS[view.miner].name} is not paid. ${who} takes that subsidy.`;
  }
  if (paid) {
    return `${MINERS[view.miner].name}'s block ${view.id} is blue. ${paid.amount.toFixed(4)} KAS is paid in ${paid.paidBy}'s coinbase, not in ${view.id} itself. Blue score ${view.blueScore}.`;
  }
  if (color === "tip") {
    return `${view.id} is still a tip. Nothing has merged it, so its coinbase has not been written and nobody has paid it yet.`;
  }
  return `${view.id} is on the selected chain. Blue score ${view.blueScore}. Its own subsidy arrives when a later chain block merges it.`;
}

export { MAX_BLOCKS, MAX_PARENTS };
