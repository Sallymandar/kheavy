import { useState } from "react";
import { Copy } from "lucide-react";
import { MINERS, type Credit, type MinerId } from "@/lib/protocol";
import { ADDRESSES, type Spend } from "@/lib/wallet";

const PAYEES: MinerId[] = ["north", "east", "west"];

export function WalletPanel({
  balance,
  pending,
  credits,
  spends,
  blockN,
  onSend,
}: {
  balance: number;
  pending: number;
  credits: Credit[];
  spends: Spend[];
  blockN: (id: string) => number;
  onSend: (to: MinerId, amount: number) => string | null;
}) {
  const [to, setTo] = useState<MinerId>("north");
  const [amount, setAmount] = useState("0.5000");
  const [notice, setNotice] = useState("Coinbase pays this address. Sends move bench KAS only.");
  const [copied, setCopied] = useState(false);

  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(ADDRESSES.you);
      setCopied(true);
    } catch {
      setCopied(false);
      setNotice("Copy failed. Select the address and copy it yourself.");
    }
  }

  const activity = [
    ...spends.map((spend) => ({
      key: spend.id,
      n: spend.at + 0.1,
      move: "Sent",
      detail: `To ${MINERS[spend.to].name}`,
      amount: -spend.amount,
    })),
    ...credits.map((credit) => ({
      key: `${credit.paidBy}-${credit.blockId}-${credit.reason}`,
      n: blockN(credit.paidBy),
      move: credit.reason === "red" ? "Red reward" : "Coinbase",
      detail:
        credit.reason === "red"
          ? `You merged reds in ${credit.paidBy}`
          : `Block ${credit.blockId} paid by ${credit.paidBy}`,
      amount: credit.amount,
    })),
  ].sort((a, b) => b.n - a.n);

  return (
    <section className="flex flex-col gap-4">
      <div className="grid min-w-0 gap-4 lg:grid-cols-[1fr_18rem]">
        <article className="rounded-lg border border-border bg-surface p-4">
          <p className="text-sm text-muted">Spendable</p>
          <p className="num mt-1 font-mono text-3xl text-gold">{balance.toFixed(4)} KAS</p>
          <p className="num mt-2 font-mono text-sm text-muted">
            {pending.toFixed(4)} KAS pending until a chain block merges your tips
          </p>
          <div className="mt-4 flex flex-col gap-2">
            <p className="text-sm text-muted">Receive</p>
            <p className="break-all font-mono text-sm text-fg">{ADDRESSES.you}</p>
            <button
              type="button"
              className="inline-flex h-11 w-fit items-center gap-2 rounded-lg border border-border px-4 text-sm text-fg"
              onClick={() => void copyAddress()}
            >
              <Copy className="size-4" />
              {copied ? "Copied" : "Copy address"}
            </button>
          </div>
        </article>

        <form
          className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4"
          onSubmit={(event) => {
            event.preventDefault();
            const error = onSend(to, Number(amount));
            setNotice(error ?? `Sent to ${MINERS[to].name}.`);
          }}
        >
          <h2 className="text-sm font-medium text-fg">Send</h2>
          <label className="flex flex-col gap-2 text-sm">
            <span className="text-muted">To</span>
            <select
              className="h-11 rounded-lg border border-border bg-bg px-3 text-fg"
              value={to}
              onChange={(event) => setTo(event.target.value as MinerId)}
            >
              {PAYEES.map((id) => (
                <option key={id} value={id}>
                  {MINERS[id].name}
                </option>
              ))}
            </select>
          </label>
          <p className="break-all font-mono text-sm text-muted">{ADDRESSES[to]}</p>
          <label className="flex flex-col gap-2 text-sm">
            <span className="text-muted">Amount</span>
            <input
              className="num h-11 rounded-lg border border-border bg-bg px-3 font-mono text-fg"
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </label>
          <button
            type="submit"
            className="h-11 rounded-lg bg-primary text-sm font-medium text-bg"
          >
            Send KAS
          </button>
          <p className="text-sm text-muted">{notice}</p>
        </form>
      </div>

      <div className="w-full min-w-0 overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[32rem] text-left text-sm">
          <thead className="bg-surface text-muted">
            <tr>
              <th className="px-3 py-3 font-medium">Move</th>
              <th className="px-3 py-3 font-medium">Detail</th>
              <th className="px-3 py-3 font-medium">KAS</th>
            </tr>
          </thead>
          <tbody>
            {activity.length === 0 ? (
              <tr className="border-t border-border">
                <td className="px-3 py-3 text-muted" colSpan={3}>
                  No payments yet. Run the network and wait for a merge.
                </td>
              </tr>
            ) : null}
            {activity.map((row) => (
              <tr key={row.key} className="border-t border-border">
                <td className="px-3 py-3 text-fg">{row.move}</td>
                <td className="px-3 py-3 text-muted">{row.detail}</td>
                <td className={`num px-3 py-3 font-mono ${row.amount < 0 ? "text-danger" : "text-gold"}`}>
                  {row.amount < 0 ? "−" : "+"}
                  {Math.abs(row.amount).toFixed(4)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
