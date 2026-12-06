import { useEffect, useMemo, useReducer, type ReactNode } from "react";
import { Coins, Cpu, GitBranch, Pause, Play, RotateCcw, Wallet } from "lucide-react";
import { HashBench } from "@/components/hash-bench";
import { DagView } from "@/components/dag-view";
import { WalletPanel } from "@/components/wallet-panel";
import {
  ADDRESSES,
  holdings,
  parseAmount,
  pendingYou,
  shortAddress,
  spendable,
  yourCredits,
  type Spend,
} from "@/lib/wallet";
import {
  MAX_BLOCKS,
  MAX_PARENTS,
  MINERS,
  LANES,
  type MinerId,
  type RawBlock,
  derive,
  chainMerge,
  explain,
  opening,
  publishLate,
  stepNetwork,
  subsidy,
  totals,
} from "@/lib/protocol";

type Tab = "net" | "hash" | "pay" | "wallet";

type Wire = { dir: "out" | "in" | "note"; text: string };

type State = {
  raw: RawBlock[];
  k: number;
  share: number;
  seq: number;
  running: boolean;
  wires: Wire[];
  selected: string;
  full: boolean;
  tab: Tab;
  spends: Spend[];
  fresh: string | null;
};

const INTRO: Wire[] = [
  { dir: "out", text: 'mining.subscribe ["kheavy-bench/1.0"]' },
  { dir: "in", text: "subscribe ok  extranonce=ae01" },
  { dir: "out", text: `mining.authorize ${shortAddress(ADDRESSES.you)}` },
  { dir: "in", text: "authorized" },
  { dir: "in", text: "mining.notify job=f parents=d,e" },
  { dir: "note", text: "synced 7 blocks. west/e is red at k=2" },
];

function push(wires: Wire[], extra: Wire[]): Wire[] {
  return wires.concat(extra).slice(-16);
}

function init(): State {
  return {
    raw: opening(),
    k: 2,
    share: 34,
    seq: 7,
    running: false,
    wires: INTRO,
    selected: "e",
    full: false,
    tab: "net",
    spends: [],
    fresh: null,
  };
}

type Action =
  | { type: "tick" }
  | { type: "toggle" }
  | { type: "reset" }
  | { type: "k"; k: number }
  | { type: "share"; share: number }
  | { type: "late" }
  | { type: "select"; id: string }
  | { type: "tab"; tab: Tab }
  | { type: "send"; to: MinerId; amount: number };

function linesFor(events: { id: string; miner: MinerId; parents: string[]; color: string; n: number }[]): Wire[] {
  const wires: Wire[] = [];
  const first = events[0];
  if (first) {
    wires.push({
      dir: "in",
      text: `mining.notify job=${first.id} parents=${first.parents.join(",")}`,
    });
  }
  for (const event of events) {
    if (event.miner === "you") {
      wires.push({
        dir: "out",
        text: `mining.submit ${shortAddress(ADDRESSES.you)} job=${event.id} nonce=${event.n}`,
      });
      wires.push({
        dir: "in",
        text:
          event.color === "red"
            ? `accepted ${event.id} but colored red. subsidy forfeited`
            : `accepted ${event.id} ${event.color}`,
      });
    } else {
      wires.push({
        dir: "note",
        text: `block ${event.id} ${MINERS[event.miner].name} ${event.color} parents ${event.parents.join(",") || "—"}`,
      });
    }
  }
  return wires;
}

function reduce(state: State, action: Action): State {
  switch (action.type) {
    case "tab":
      return { ...state, tab: action.tab };
    case "send":
      return {
        ...state,
        spends: state.spends.concat({
          id: `s${state.spends.length + 1}`,
          to: action.to,
          amount: action.amount,
          at: state.seq,
        }),
      };
    case "select":
      return { ...state, selected: action.id };
    case "toggle":
      return { ...state, running: state.full ? false : !state.running };
    case "share":
      return { ...state, share: action.share };
    case "k":
      return {
        ...state,
        k: action.k,
        wires: push(state.wires, [{ dir: "note", text: `GHOSTDAG k set to ${action.k}. recolored` }]),
      };
    case "reset":
      return { ...init(), tab: state.tab };
    case "late": {
      const result = publishLate(state.raw, state.k, state.seq);
      if (!result) return { ...state, running: false, full: true };
      return {
        ...state,
        raw: result.raw,
        seq: result.seq,
        selected: result.events[0]?.id ?? state.selected,
        fresh: result.events.at(-1)?.id ?? state.fresh,
        full: result.raw.length >= MAX_BLOCKS,
        running: result.raw.length >= MAX_BLOCKS ? false : state.running,
        wires: push(state.wires, [
          { dir: "note", text: "withheld block published against an old tip" },
          ...linesFor(result.events),
        ]),
      };
    }
    case "tick": {
      const result = stepNetwork(state.raw, state.k, state.share, state.seq);
      if (!result) return { ...state, running: false, full: true };
      return {
        ...state,
        raw: result.raw,
        seq: result.seq,
        selected: result.events.at(-1)?.id ?? state.selected,
        fresh: result.events.at(-1)?.id ?? state.fresh,
        full: result.raw.length >= MAX_BLOCKS,
        running: result.raw.length >= MAX_BLOCKS ? false : state.running,
        wires: push(state.wires, linesFor(result.events)),
      };
    }
    default:
      return state;
  }
}

export function Bench() {
  const [state, dispatch] = useReducer(reduce, undefined, init);
  const derived = useMemo(() => derive(state.raw, state.k), [state.raw, state.k]);
  const ledger = useMemo(() => totals(derived), [derived]);
  const balance = spendable(ledger.you.kas, state.spends);
  const held = holdings(
    {
      you: ledger.you.kas,
      north: ledger.north.kas,
      east: ledger.east.kas,
      west: ledger.west.kas,
    },
    state.spends,
  );
  const pending = pendingYou(derived);
  const incoming = yourCredits(derived.credits);
  const blues = derived.views.filter((block) => derived.color.get(block.id) === "blue").length;
  const reds = derived.views.filter((block) => derived.color.get(block.id) === "red").length;

  useEffect(() => {
    if (!state.running) return;
    const id = window.setInterval(() => dispatch({ type: "tick" }), 1100);
    return () => window.clearInterval(id);
  }, [state.running]);

  return (
    <main className="mx-auto flex w-full min-w-0 max-w-5xl flex-col gap-5 px-4 py-5 sm:px-6 sm:py-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-sm text-primary">Kaspa mining protocol</p>
          <h1 className="text-3xl font-medium tracking-tight text-fg">kHeavy</h1>
          <p className="mt-1 max-w-xl text-sm text-muted">
            Proof of work is kHeavyHash. Order and pay are GHOSTDAG. This bench runs both, slowed down so a merge is visible.
          </p>
        </div>
        <button
          type="button"
          className="press num font-mono text-sm text-gold"
          onClick={() => dispatch({ type: "tab", tab: "wallet" })}
        >
          Wallet {balance.toFixed(4)} KAS
        </button>
      </header>

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Blocks" value={String(derived.views.length)} live={state.running} />
        <Stat label="Blue" value={String(blues)} />
        <Stat label="Red" value={String(reds)} />
        <Stat label="k" value={String(state.k)} />
      </dl>
      <p className="num break-words font-mono text-sm text-muted">
        {LANES.map((id) => `${MINERS[id].name} ${held[id].toFixed(2)}`).join("   ·   ")}
      </p>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Protocol views">
        <TabButton active={state.tab === "net"} icon={<GitBranch className="size-4" />} onClick={() => dispatch({ type: "tab", tab: "net" })}>
          Network
        </TabButton>
        <TabButton active={state.tab === "hash"} icon={<Cpu className="size-4" />} onClick={() => dispatch({ type: "tab", tab: "hash" })}>
          kHeavyHash
        </TabButton>
        <TabButton active={state.tab === "pay"} icon={<Coins className="size-4" />} onClick={() => dispatch({ type: "tab", tab: "pay" })}>
          Coinbase
        </TabButton>
        <TabButton active={state.tab === "wallet"} icon={<Wallet className="size-4" />} onClick={() => dispatch({ type: "tab", tab: "wallet" })}>
          Wallet
        </TabButton>
      </div>

      {state.tab === "net" ? (
        <section className="flex min-w-0 flex-col gap-4">
          <DagView
            derived={derived}
            selected={state.selected}
            fresh={state.fresh}
            tipId={derived.tipId}
            against={chainMerge(state.selected, derived)?.entry.against ?? []}
            onSelect={(id) => dispatch({ type: "select", id })}
          />
          <div className="flex flex-wrap gap-3 text-sm text-muted">
            <Legend swatch="bg-primary" label="Blue, paid" />
            <Legend swatch="bg-danger" label="Red, forfeited" />
            <Legend swatch="border border-primary bg-surface" label="Unpaid" />
            <Legend swatch="border border-danger bg-transparent" label="In the anticone" />
            <span>The teal ring is the selected chain. A coral ring is a blue block beside the one you selected.</span>
          </div>
          <article className="rounded-lg border border-border bg-surface p-4">
            <h2 className="font-mono text-sm text-primary">Block {state.selected}</h2>
            <SelectedFacts id={state.selected} derived={derived} k={state.k} />
            <p className="mt-3 text-sm leading-6 text-fg">{explain(state.selected, derived, state.k)}</p>
          </article>

          <div className="grid min-w-0 gap-4 lg:grid-cols-[1fr_18rem]">
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="press inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-bg disabled:opacity-50"
                  disabled={state.full}
                  onClick={() => dispatch({ type: "toggle" })}
                >
                  {state.running ? <Pause className="size-4" /> : <Play className="size-4" />}
                  {state.running ? "Pause" : "Run network"}
                </button>
                <button
                  type="button"
                  className="press h-11 rounded-lg border border-border bg-surface px-4 text-sm text-fg disabled:opacity-50"
                  disabled={state.full || state.running}
                  onClick={() => dispatch({ type: "tick" })}
                >
                  Step
                </button>
                <button
                  type="button"
                  className="press h-11 rounded-lg border border-border bg-surface px-4 text-sm text-fg disabled:opacity-50"
                  disabled={state.full}
                  onClick={() => dispatch({ type: "late" })}
                >
                  Publish late
                </button>
                <button
                  type="button"
                  className="press inline-flex h-11 items-center gap-2 rounded-lg border border-border px-4 text-sm text-fg"
                  onClick={() => dispatch({ type: "reset" })}
                >
                  <RotateCcw className="size-4" />
                  Reset
                </button>
              </div>
              {state.full ? (
                <p className="text-sm text-gold">Window is full at {MAX_BLOCKS} blocks. Reset to mine again.</p>
              ) : null}
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="flex flex-col gap-2 text-sm">
                  <span className="text-muted">Your hashrate share · {state.share}%</span>
                  <input
                    type="range"
                    min={0}
                    max={80}
                    value={state.share}
                    onChange={(event) => dispatch({ type: "share", share: Number(event.target.value) })}
                  />
                </label>
                <label className="flex flex-col gap-2 text-sm">
                  <span className="text-muted">
                    GHOSTDAG k · {state.k}
                    {reds === 0 ? ". every merge fits" : `. ${reds} red`}
                  </span>
                  <input
                    type="range"
                    min={1}
                    max={6}
                    value={state.k}
                    onChange={(event) => dispatch({ type: "k", k: Number(event.target.value) })}
                  />
                </label>
              </div>
            </div>
            <div className="flex max-h-80 flex-col rounded-lg border border-border bg-surface">
              <h2 className="border-b border-border px-3 py-2 font-mono text-sm text-muted">stratum</h2>
              <ol className="flex flex-col gap-2 overflow-y-auto px-3 py-3 font-mono text-sm">
                {state.wires.map((wire, index) => (
                  <li
                    key={`${index}-${wire.text}`}
                    className={`break-all ${
                      wire.dir === "out" ? "text-fg" : wire.dir === "in" ? "text-primary" : "text-muted"
                    }`}
                  >
                    {wire.dir === "note" ? "· " : wire.dir === "out" ? "→ " : "← "}
                    {wire.text}
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>
      ) : null}

      {state.tab === "hash" ? (
        <section className="rounded-lg border border-border bg-surface-2 p-4">
          <HashBench />
        </section>
      ) : null}

      {state.tab === "wallet" ? (
        <WalletPanel
          balance={balance}
          pending={pending}
          credits={incoming}
          spends={state.spends}
          blockN={(id) => derived.byId.get(id)?.n ?? 0}
          onSend={(to, raw) => {
            const amount = parseAmount(String(raw));
            if (amount === null) return "Enter an amount greater than zero.";
            if (amount > balance) return "Not enough spendable KAS. Pending rewards are not spendable yet.";
            dispatch({ type: "send", to, amount });
            return null;
          }}
        />
      ) : null}

      {state.tab === "pay" ? (
        <section className="flex flex-col gap-4">
          <div className="w-full min-w-0 overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-[32rem] text-left text-sm">
              <thead className="bg-surface text-muted">
                <tr>
                  <th className="px-3 py-3 font-medium">Miner</th>
                  <th className="px-3 py-3 font-medium">Blues paid</th>
                  <th className="px-3 py-3 font-medium">Reds</th>
                  <th className="px-3 py-3 font-medium">Unpaid</th>
                  <th className="px-3 py-3 font-medium">Mined</th>
                  <th className="px-3 py-3 font-medium">Held</th>
                </tr>
              </thead>
              <tbody>
                {(Object.keys(MINERS) as MinerId[]).map((id) => (
                  <tr key={id} className="border-t border-border">
                    <td className="px-3 py-3 text-fg">{MINERS[id].name}</td>
                    <td className="num px-3 py-3 font-mono">{ledger[id].blue}</td>
                    <td className="num px-3 py-3 font-mono">{ledger[id].red}</td>
                    <td className="num px-3 py-3 font-mono">{ledger[id].unpaid}</td>
                    <td className="num px-3 py-3 font-mono">{ledger[id].kas.toFixed(4)}</td>
                    <td className="num px-3 py-3 font-mono text-gold">{held[id].toFixed(4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <Rule
              title="Blue reward"
              body="A chain block's coinbase pays its selected parent and every blue block in the mergeset. The miner is paid later, by whoever merges them."
            />
            <Rule
              title="Red reward"
              body="A red block's miner gets nothing. The subsidy is summed and paid to the miner of the chain block that merged it."
            />
            <Rule
              title="Only the chain pays"
              body="Side blocks can be blue and still not spend their own coinbase. The selected-parent chain is the ledger."
            />
            <Rule
              title="Bench emission"
              body={`Subsidy starts at ${subsidy(0).toFixed(2)} KAS and halves across 24 blocks. Mainnet decays monthly, on DAA score, not like this.`}
            />
          </div>
        </section>
      ) : null}

      <footer className="border-t border-border pt-4 text-sm text-muted">
        Bench limits: k you set, {MAX_PARENTS} parents, one merge at a time. The wallet spends the bench balance this page mined. Mainnet is 10 blocks a second, k = 124, 16 parents, same kHeavyHash. No pool, no real KAS.
      </footer>
    </main>
  );
}

function SelectedFacts({
  id,
  derived,
  k,
}: {
  id: string;
  derived: ReturnType<typeof derive>;
  k: number;
}) {
  const view = derived.byId.get(id);
  if (!view) return null;
  const color = derived.color.get(id) ?? "tip";
  const paid = derived.credits.find((credit) => credit.reason === "blue" && credit.blockId === id);
  const entry = chainMerge(id, derived)?.entry;
  const pay =
    color === "red" ? "forfeited" : paid ? `${paid.amount.toFixed(4)} KAS` : "unpaid";
  return (
    <p className="mt-2 flex flex-wrap gap-2">
      <Fact>{color}</Fact>
      <Fact>blue score {view.blueScore}</Fact>
      <Fact>k {k}</Fact>
      {entry ? (
        <Fact>
          anticone {entry.anticone}
          {entry.against.length ? ` · ${entry.against.join(" ")}` : ""}
        </Fact>
      ) : null}
      <Fact>{pay}</Fact>
    </p>
  );
}

function Fact({ children }: { children: ReactNode }) {
  return <span className="rounded-md border border-border px-2 py-1 font-mono text-sm text-muted">{children}</span>;
}

function Stat({ label, value, live }: { label: string; value: string; live?: boolean }) {
  return (
    <div className="rounded-lg border border-border bg-surface px-3 py-3">
      <dt className="flex items-center gap-2 text-sm text-muted">
        {live ? <span className="live-dot size-2 rounded-full bg-primary" /> : null}
        {label}
      </dt>
      <dd className="num mt-1 font-mono text-lg text-fg">{value}</dd>
    </div>
  );
}

function Legend({ swatch, label }: { swatch: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className={`size-3 rounded-full ${swatch}`} />
      {label}
    </span>
  );
}

function TabButton({
  active,
  icon,
  children,
  onClick,
}: {
  active: boolean;
  icon: ReactNode;
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      className={
        active
          ? "press inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-bg"
          : "press inline-flex h-11 items-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm text-fg"
      }
      onClick={onClick}
    >
      {icon}
      {children}
    </button>
  );
}

function Rule({ title, body }: { title: string; body: string }) {
  return (
    <article className="rounded-lg border border-border bg-surface p-4">
      <h2 className="text-sm font-medium text-fg">{title}</h2>
      <p className="mt-2 text-sm leading-6 text-muted">{body}</p>
    </article>
  );
}
