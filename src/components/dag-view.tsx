import { useEffect, useRef } from "react";
import { LANES, MINERS, type Derived, type MinerId } from "@/lib/protocol";

const COL = 78;
const ROW = 72;
const PAD_X = 28;
const PAD_Y = 36;
const R = 16;

function laneOf(miner: MinerId): number {
  return LANES.indexOf(miner);
}

export function DagView({
  derived,
  selected,
  fresh,
  tipId,
  against,
  onSelect,
}: {
  derived: Derived;
  selected: string;
  fresh: string | null;
  tipId: string;
  against: string[];
  onSelect: (id: string) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const maxWave = derived.views.reduce((max, block) => Math.max(max, block.wave), 0);
  const width = PAD_X + 56 + maxWave * COL + 36;
  const height = PAD_Y + (LANES.length - 1) * ROW + 36;
  const chain = new Set(derived.chain);
  const marked = new Set(against);

  useEffect(() => {
    const el = scroller.current;
    if (!el || !fresh) return;
    el.scrollLeft = el.scrollWidth;
  }, [fresh, maxWave]);

  const spots = new Map<string, { x: number; y: number }>();
  const bump = new Map<string, number>();
  for (const block of derived.views) {
    const key = `${block.wave}:${block.miner}`;
    const n = bump.get(key) ?? 0;
    bump.set(key, n + 1);
    spots.set(block.id, {
      x: PAD_X + 56 + block.wave * COL + n * 16,
      y: PAD_Y + laneOf(block.miner) * ROW,
    });
  }

  function pos(id: string) {
    return spots.get(id) ?? { x: 0, y: 0 };
  }

  return (
    <div ref={scroller} className="w-full min-w-0 overflow-x-auto rounded-lg border border-border bg-surface">
      <svg
        width={width}
        height={height}
        role="group"
        aria-label="BlockDAG. Teal blocks are paid blues. A hollow block on the ring is the chain tip, still unpaid. Coral blocks are red."
        className="block"
      >
        {LANES.map((miner) => {
          const y = PAD_Y + laneOf(miner) * ROW;
          return (
            <g key={miner}>
              <line
                x1={48}
                x2={width - 16}
                y1={y}
                y2={y}
                stroke="var(--color-border)"
                strokeWidth={1}
              />
              <text x={12} y={y + 4} fill="var(--color-muted)" fontSize={11} fontFamily="var(--font-mono)">
                {MINERS[miner].mark}
              </text>
            </g>
          );
        })}
        {derived.views.flatMap((block) =>
          block.parents.map((pid) => {
            const parent = derived.byId.get(pid);
            if (!parent) return null;
            const a = pos(parent.id);
            const b = pos(block.id);
            const selectedEdge = block.selectedParent === pid;
            const onChain = chain.has(block.id) && chain.has(pid) && selectedEdge;
            const hot = block.id === selected || pid === selected;
            const mid = Math.max(28, (b.x - a.x) / 2);
            return (
              <path
                key={`${pid}-${block.id}`}
                d={`M ${a.x + R} ${a.y} C ${a.x + mid} ${a.y}, ${b.x - mid} ${b.y}, ${b.x - R} ${b.y}`}
                fill="none"
                stroke={onChain ? "var(--color-primary)" : hot ? "var(--color-fg)" : "var(--color-border)"}
                strokeWidth={onChain ? 2.25 : hot ? 1.75 : 1.25}
                strokeDasharray={selectedEdge ? undefined : "4 4"}
              />
            );
          }),
        )}
        {derived.views.map((block) => {
          const { x, y } = pos(block.id);
          const color = derived.color.get(block.id) ?? "tip";
          const active = selected === block.id;
          const frontier = block.id === tipId;
          const filled = color === "red" || (color === "blue" && !frontier);
          const fill = color === "red" ? "var(--color-danger)" : filled ? "var(--color-primary)" : "var(--color-surface)";
          const ink = filled ? "var(--color-bg)" : "var(--color-fg)";
          const onChain = chain.has(block.id);
          const inAnticone = marked.has(block.id);
          return (
            <g key={block.id} className={fresh === block.id ? "block-arrive" : undefined}>
              {inAnticone ? (
                <circle
                  cx={x}
                  cy={y}
                  r={24}
                  fill="none"
                  stroke="var(--color-danger)"
                  strokeWidth={1.5}
                  className="pointer-events-none"
                />
              ) : null}
              {onChain ? (
                <circle
                  cx={x}
                  cy={y}
                  r={21}
                  fill="none"
                  stroke="var(--color-primary)"
                  strokeWidth={1}
                  className="pointer-events-none"
                />
              ) : null}
              <circle
                cx={x}
                cy={y}
                r={22}
                fill="transparent"
                role="button"
                tabIndex={0}
                aria-label={`${block.id} ${color} ${MINERS[block.miner].name}${inAnticone ? ", in the anticone" : ""}`}
                className="cursor-pointer"
                onClick={() => onSelect(block.id)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onSelect(block.id);
                  }
                }}
              />
              <circle
                cx={x}
                cy={y}
                r={R}
                fill={fill}
                stroke={active ? "var(--color-fg)" : frontier || color === "tip" ? "var(--color-primary)" : "transparent"}
                strokeWidth={active ? 2 : 1.5}
                className="pointer-events-none"
              />
              <text
                x={x}
                y={y + 4}
                textAnchor="middle"
                fill={ink}
                fontSize={block.id.length > 2 ? 9 : 12}
                fontFamily="var(--font-mono)"
                className="pointer-events-none"
              >
                {block.id}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
