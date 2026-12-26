import { PLAN_OUTLINE, PLAN_STATIC, ROOMS } from "@/content/house";
import { pick } from "@/content/site";
import { cn } from "@/lib/utils";

const VIEW = "20 -150 1420 1150";

/**
 * 簡略化した間取り図。図面の上側が富士山の方向。
 * 部屋を押せるようにする場合も、キーボードや読み上げには別に置く部屋名のリストを使う（図は装飾扱い）。
 */
export function PlanDrawing({
  floor,
  locale,
  active,
  onSelect,
  fujiLabel,
  className,
}: {
  floor: 1 | 2;
  locale: string;
  active?: string | null;
  onSelect?: (id: string) => void;
  /** 富士山の方向を示す文字 */
  fujiLabel: string;
  className?: string;
}) {
  const text = "pointer-events-none select-none font-sans";
  return (
    <span className={cn("plan block", className)}>
      <svg viewBox={VIEW} className="w-full overflow-visible" aria-hidden>
        {/* 富士山の方向 */}
        <g className="text-accent">
          <path
            d="M430 -18C520 -40 588 -74 648 -112C668 -124 684 -134 700 -139H756C772 -134 788 -124 808 -112C868 -74 936 -40 1026 -18"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          <text x="728" y="-30" textAnchor="middle" className={cn(text, "plan-name")} fill="currentColor">
            {fujiLabel}
          </text>
        </g>

        <polygon points={PLAN_OUTLINE[floor]} className="fill-surface" />
        {PLAN_STATIC.filter((s) => s.floor === floor).map((s) => (
          <polygon
            key={s.points}
            points={s.points}
            className={cn("stroke-rule-strong", s.kind === "private" ? "fill-rule" : "fill-transparent")}
            strokeWidth="1.6"
          />
        ))}
        {ROOMS.filter((r) => r.floor === floor).map((r) => {
          const on = r.id === active;
          return (
            <polygon
              key={r.id}
              points={r.points}
              strokeWidth={on ? 3 : 2}
              onClick={onSelect ? () => onSelect(r.id) : undefined}
              className={cn(
                "stroke-soft transition-[fill] duration-500",
                on ? "fill-accent" : "fill-ground",
                onSelect && "cursor-pointer hover:fill-accent/35",
                onSelect && on && "hover:fill-accent",
              )}
            />
          );
        })}
        <polygon points={PLAN_OUTLINE[floor]} fill="none" className="stroke-fg" strokeWidth="5" strokeLinejoin="round" />

        {PLAN_STATIC.filter((s) => s.floor === floor && s.name && s.label).map((s) => (
          <text key={s.points} x={s.label![0]} y={s.label![1]} textAnchor="middle" className={cn(text, "plan-note fill-faint")}>
            {pick(s.name!, locale)}
          </text>
        ))}
        {ROOMS.filter((r) => r.floor === floor).map((r) => {
          const on = r.id === active;
          const [x, y] = r.label;
          const name = pick(r.name, locale);
          // 長い部屋名は2行に分ける
          const cut = r.id === "hall" || r.id === "shower" ? name.search(/[ ・]/) : -1;
          const lines = cut > 0 ? [name.slice(0, cut), name.slice(cut + 1)] : [name];
          const label = cn(text, "plan-name font-medium transition-[fill] duration-500", on ? "fill-surface" : "fill-fg");
          return (
            <g key={r.id}>
              <text x={x} y={y} textAnchor="middle" className={cn(label, "plan-full", r.id === "laundry" && "plan-tight")}>
                {lines.map((line, i) => (
                  <tspan key={line} x={x} dy={i === 0 ? 0 : 36}>
                    {line}
                  </tspan>
                ))}
              </text>
              {r.short !== null ? (
                <text x={x} y={y} textAnchor="middle" className={cn(label, "plan-short")}>
                  {r.short ? pick(r.short, locale) : name}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
    </span>
  );
}
