import { useEffect, useMemo, useRef, useState } from "react";
import {
  DEMO_PREPOW,
  DEMO_TIMESTAMP,
  bytesToHex,
  generateMatrix,
  hexToBytes,
  kHeavyHash,
  matrixRank,
  meetsTarget,
  powHex,
} from "@/lib/kheavyhash";

export function HashBench() {
  const [preHex, setPreHex] = useState(() => bytesToHex(DEMO_PREPOW));
  const [nonce, setNonce] = useState(0);
  const [bits, setBits] = useState(10);
  const [tries, setTries] = useState(0);
  const [grinding, setGrinding] = useState(false);
  const [rate, setRate] = useState(0);
  const [note, setNote] = useState("One hash of the template. Spin the nonce or grind until the target hits.");
  const stop = useRef(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const prePow = useMemo(() => hexToBytes(preHex, 32), [preHex]);
  const matrix = useMemo(() => (prePow ? generateMatrix(prePow) : null), [prePow]);
  const rank = matrix ? matrixRank(matrix) : 0;
  const trace = useMemo(() => {
    if (!prePow || !matrix) return null;
    return kHeavyHash(prePow, DEMO_TIMESTAMP, BigInt(nonce), matrix);
  }, [prePow, matrix, nonce]);
  const hit = trace ? meetsTarget(trace.heavy, bits) : false;

  useEffect(() => {
    return () => {
      stop.current = true;
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !matrix) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const image = ctx.createImageData(64, 64);
    for (let i = 0; i < matrix.length; i++) {
      const t = matrix[i] / 15;
      const o = i * 4;
      image.data[o] = Math.round(18 + t * 50);
      image.data[o + 1] = Math.round(48 + t * 150);
      image.data[o + 2] = Math.round(44 + t * 120);
      image.data[o + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
  }, [matrix]);

  async function grind() {
    if (!prePow || !matrix || grinding) return;
    stop.current = false;
    setGrinding(true);
    setNote("Grinding nonces on this template. The matrix stays fixed.");
    let n = nonce;
    let seen = 0;
    const started = performance.now();
    let found = false;
    while (!stop.current && seen < 250000) {
      const step = kHeavyHash(prePow, DEMO_TIMESTAMP, BigInt(n), matrix);
      seen++;
      if (meetsTarget(step.heavy, bits)) {
        setNonce(n);
        found = true;
        break;
      }
      n++;
      if (seen % 250 === 0) {
        setNonce(n);
        setTries(seen);
        setRate(Math.round(seen / ((performance.now() - started) / 1000)));
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }
    const seconds = (performance.now() - started) / 1000;
    setTries(seen);
    setRate(Math.round(seen / Math.max(seconds, 0.001)));
    setGrinding(false);
    setNote(
      found
        ? `Nonce ${n} clears ${bits} leading zero bits. A pool would accept this share.`
        : "Stopped before a hit. Lower the target or grind again.",
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[16rem_1fr]">
      <div className="flex flex-col gap-4">
        <label className="flex flex-col gap-2 text-sm">
          <span className="text-muted">Leading zero bits</span>
          <input
            type="range"
            min={8}
            max={16}
            value={bits}
            onChange={(event) => setBits(Number(event.target.value))}
          />
          <span className="num font-mono text-fg">{bits} bits · about 1 in {2 ** bits}</span>
        </label>
        <label className="flex flex-col gap-2 text-sm">
          <span className="text-muted">Nonce</span>
          <input
            className="num h-11 rounded-lg border border-border bg-surface px-3 font-mono text-fg"
            inputMode="numeric"
            value={nonce}
            onChange={(event) => setNonce(Math.max(0, Number(event.target.value) || 0))}
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="h-11 rounded-lg bg-primary px-4 text-sm font-medium text-bg disabled:opacity-50"
            disabled={!trace || grinding}
            onClick={() => {
              setNonce((n) => n + 1);
              setNote("Nonce stepped. Most hashes miss. That is the work.");
            }}
          >
            Step nonce
          </button>
          <button
            type="button"
            className="h-11 rounded-lg border border-border bg-surface px-4 text-sm font-medium text-fg disabled:opacity-50"
            disabled={!trace || grinding}
            onClick={() => void grind()}
          >
            {grinding ? "Grinding" : "Grind"}
          </button>
          {grinding ? (
            <button
              type="button"
              className="h-11 rounded-lg border border-border px-4 text-sm text-fg"
              onClick={() => {
                stop.current = true;
              }}
            >
              Stop
            </button>
          ) : null}
        </div>
        <p className="num font-mono text-sm text-muted">
          {tries ? `${tries} hashes · ${rate} H/s` : "Idle"}
        </p>
        <p className="text-sm text-muted">{note}</p>
      </div>

      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-2 text-sm">
          <span className="text-muted">prePowHash · 32 bytes, seeds the matrix</span>
          <input
            className="h-11 w-full rounded-lg border border-border bg-surface px-3 font-mono text-sm text-fg"
            spellCheck={false}
            value={preHex}
            onChange={(event) => setPreHex(event.target.value.trim())}
          />
        </label>
        {!prePow ? <p className="text-sm text-danger">Need 64 hex characters.</p> : null}
        <div className="grid gap-3 md:grid-cols-[8rem_1fr]">
          <div className="rounded-lg border border-border bg-surface p-3">
            <canvas ref={canvasRef} width={64} height={64} className="matrix-canvas" />
            <p className="mt-2 font-mono text-sm text-muted">rank {rank}</p>
          </div>
          <ol className="flex flex-col gap-3">
            <Stage
              n="1"
              title="cSHAKE256 · ProofOfWorkHash"
              body="prePowHash, timestamp, 32 zero bytes, nonce."
              hex={trace ? powHex(trace.pow) : "—"}
            />
            <Stage
              n="2"
              title="Matrix × nibbles, then XOR"
              body="64×64 nibbles from xoshiro256++, seeded once per template."
              hex={trace ? powHex(trace.mixed) : "—"}
            />
            <Stage
              n="3"
              title="cSHAKE256 · HeavyHash"
              body={hit ? `At or below the ${bits}-bit target.` : `Above the ${bits}-bit target.`}
              hex={trace ? powHex(trace.heavy) : "—"}
              mark={hit ? "hit" : "miss"}
            />
          </ol>
        </div>
        <p className="break-all font-mono text-sm text-muted">
          mining.notify ["job-1", "{prePow ? bytesToHex(prePow).slice(0, 16) : "…"}…", "{DEMO_TIMESTAMP.toString()}"]
        </p>
      </div>
    </div>
  );
}

function Stage({
  n,
  title,
  body,
  hex,
  mark,
}: {
  n: string;
  title: string;
  body: string;
  hex: string;
  mark?: "hit" | "miss";
}) {
  return (
    <li className="rounded-lg border border-border bg-surface px-3 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-medium text-fg">
          <span className="mr-2 font-mono text-primary">{n}</span>
          {title}
        </h3>
        {mark === "hit" ? <span className="font-mono text-sm text-gold">hit</span> : null}
        {mark === "miss" ? <span className="font-mono text-sm text-muted">miss</span> : null}
      </div>
      <p className="mt-1 text-sm text-muted">{body}</p>
      <p className="num mt-2 break-all font-mono text-sm text-fg">{hex}</p>
    </li>
  );
}
