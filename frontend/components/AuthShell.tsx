"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/lib/auth";
import { LeaderboardMock } from "./LeaderboardMock";
import { Logo } from "./ui";

/** Split layout for login / register. Redirects away if already logged in. */
export function AuthShell({ panelLine, children }: { panelLine: string; children: React.ReactNode }) {
  const { user } = useAuth();
  const router = useRouter();
  const params = useSearchParams();

  useEffect(() => {
    if (user) router.replace(params.get("next") || "/dashboard");
  }, [user, router, params]);

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="flex flex-col px-5 py-8 md:px-12">
        <Logo />
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[420px] animate-fadeIn">{children}</div>
        </div>
      </div>
      <div className="relative hidden flex-col items-center justify-center overflow-hidden bg-ink p-12 lg:flex">
        <div className="bg-grid absolute inset-0 [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]" />
        <div className="absolute -right-32 -top-32 h-[480px] w-[480px] rounded-full bg-brand/25 blur-[120px]" />
        <div className="relative flex flex-col items-center">
          <LeaderboardMock />
          <p className="mt-10 max-w-sm text-center font-display text-2xl font-semibold text-white">{panelLine}</p>
        </div>
      </div>
    </div>
  );
}

export function PasswordStrength({ value }: { value: string }) {
  let score = 0;
  if (value.length >= 8) score++;
  if (/[A-Z]/.test(value) && /[a-z]/.test(value)) score++;
  if (/\d/.test(value)) score++;
  if (/[^A-Za-z0-9]/.test(value) || value.length >= 14) score++;
  const colors = ["bg-danger", "bg-warn", "bg-yellow-400", "bg-brand"];
  const labels = ["Weak", "Fair", "Good", "Strong"];
  if (!value) return null;
  return (
    <div className="mt-2">
      <div className="flex gap-1.5">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={`h-1.5 flex-1 rounded-full ${i < score ? colors[Math.max(0, score - 1)] : "bg-line"}`} />
        ))}
      </div>
      <p className="mt-1 text-xs text-muted">{labels[Math.max(0, score - 1)]}</p>
    </div>
  );
}
