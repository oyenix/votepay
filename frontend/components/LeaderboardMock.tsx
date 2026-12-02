import { Crown, Flame } from "lucide-react";

const ROWS = [
  { name: "Adaeze N.", votes: "4,210 votes", pct: 52, grad: "from-[#C6FF3D] to-[#4CC9FF]", bar: "bg-brand", lead: true },
  { name: "Tolani B.", votes: "2,630 votes", pct: 32, grad: "from-[#FF5CA8] to-[#8B5CF6]", bar: "bg-bubble" },
  { name: "Halima S.", votes: "1,290 votes", pct: 16, grad: "from-[#FFD23F] to-[#FF5CA8]", bar: "bg-grape" },
];

/** Static demo card used on the landing hero and auth pages. */
export function LeaderboardMock() {
  return (
    <div className="relative w-full max-w-[420px]">
      <div className="card relative rotate-[1.5deg] p-6">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-display text-xl font-extrabold tracking-tight">Campus Queen 2026</h3>
          <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-ink bg-brand px-2.5 py-0.5 font-display text-[11px] font-extrabold tracking-wider shadow-[2px_2px_0_0_#0D0D0D]">
            <span className="h-2 w-2 animate-pulse rounded-full bg-ink" />
            LIVE
          </span>
        </div>
        <p className="mt-1 text-sm font-medium text-muted">Most Beautiful Girl · ₦100 per vote</p>

        <ol className="mt-5 space-y-4">
          {ROWS.map((r, i) => (
            <li key={r.name} className="flex items-center gap-3">
              <span className="num w-4 text-sm font-extrabold">{i + 1}</span>
              <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-gradient-to-br font-display text-xs font-extrabold ${r.grad}`}>
                {r.name.split(" ").map((p) => p[0]).join("")}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-1.5 font-bold">
                    {r.name}
                    {r.lead && <Crown className="h-4 w-4 fill-gold text-ink" />}
                  </span>
                  <span className="num font-bold">{r.votes}</span>
                </div>
                <div className="mt-1.5 h-3 overflow-hidden rounded-full border-2 border-ink bg-white">
                  <div className={`h-full border-r-2 border-ink ${r.bar}`} style={{ width: `${r.pct}%` }} />
                </div>
              </div>
              <span className="num w-10 text-right text-sm font-bold text-muted">{r.pct}%</span>
            </li>
          ))}
        </ol>
        <p className="mt-5 border-t-2 border-dashed border-ink/20 pt-4 text-xs font-medium text-muted">8,130 votes · updated just now</p>
      </div>

      <span className="sticker absolute -right-3 -top-5 rotate-6 bg-bubble text-ink">
        <Flame className="h-4 w-4" /> +120 votes
      </span>
    </div>
  );
}