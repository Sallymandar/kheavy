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
  onSelect,
}: {
  derived: Derived;
  selected: string;
  onSelect: (id: string) => void;
}) {
  const maxWave = derived.views.reduce((max, block) => Math.max(max, block.wave), 0);
  const width = PAD_X + 56 + maxWave * COL + 36;
  const height = PAD_Y + (LANES.length - 1) * ROW + 36;
  const chain = new Set(derived.chain);

  function pos(wave: number, miner: MinerId) {
    return { x: PAD_X + 56 + wave * COL, y: PAD_Y + laneOf(miner) * ROW };
  }

  return (
    <div className="w-full min-w-0 overflow-x-auto rounded-lg border border-border bg-surface">
      <svg
        width={width}
        height={height}
        role="img"
        aria-label="BlockDAG. Teal blocks are blue, coral blocks are red, hollow blocks are unpaid tips."
        className="block"
      >
        {LANES.map((miner) => {
          const y = PAD_Y + laneOf(miner) * ROW;
          return (
            <text
              key={miner}
              x={12}
              y={y + 4}
              fill="var(--color-muted)"
              fontSize={11}
              fontFamily="var(--font-mono)"
            >
              {MINERS[miner].mark}
            </text>
          );
        })}
        {derived.views.flatMap((block) =>
          block.parents.map((pid) => {
            const parent = derived.byId.get(pid);
            if (!parent) return null;
            const a = pos(parent.wave, parent.miner);
            const b = pos(block.wave, block.miner);
            const selectedEdge = block.selectedParent === pid;
            const onChain = chain.has(block.id) && chain.has(pid) && selectedEdge;
            const mid = Math.max(28, (b.x - a.x) / 2);
            return (
              <path
                key={`${pid}-${block.id}`}
                d={`M ${a.x + R} ${a.y} C ${a.x + mid} ${a.y}, ${b.x - mid} ${b.y}, ${b.x - R} ${b.y}`}
                fill="none"
                stroke={onChain ? "var(--color-primary)" : "var(--color-border)"}
                strokeWidth={onChain ? 2.25 : 1.25}
                strokeDasharray={selectedEdge ? undefined : "4 4"}
              />
            );
          }),
        )}
        {derived.views.map((block) => {
          const { x, y } = pos(block.wave, block.miner);
          const color = derived.color.get(block.id) ?? "tip";
          const active = selected === block.id;
          const fill =
            color === "blue"
              ? "var(--color-primary)"
              : color === "red"
                ? "var(--color-danger)"
                : "var(--color-surface)";
          const ink = color === "tip" ? "var(--color-fg)" : "var(--color-bg)";
          return (
            <g key={block.id}>
              <circle
                cx={x}
                cy={y}
                r={22}
                fill="transparent"
                role="button"
                tabIndex={0}
                aria-label={`${block.id} ${color} ${MINERS[block.miner].name}`}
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
                stroke={active ? "var(--color-fg)" : color === "tip" ? "var(--color-primary)" : "transparent"}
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
