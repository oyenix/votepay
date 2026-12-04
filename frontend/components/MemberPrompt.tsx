// File: frontend/components/MemberPrompt.tsx
"use client";

import { UserCheck } from "lucide-react";
import Link from "next/link";

/** Shown instead of a buy/bid form when nobody is logged in.
 *  Bidders and award buyers must be registered members; voters don't. */
export function MemberPrompt({ action }: { action: string }) {
  const next = typeof window !== "undefined" ? encodeURIComponent(window.location.pathname) : "";
  return (
    <div className="mt-6 rounded-2xl border-2 border-ink bg-white p-5 text-center">
      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border-2 border-ink bg-brand">
        <UserCheck className="h-6 w-6" />
      </span>
      <p className="mt-3 font-display text-lg font-extrabold">Log in to {action}</p>
      <p className="mt-1 text-sm text-muted">
        Only registered members can {action}, so the organizer knows who is buying. It&apos;s free and takes a minute.
      </p>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <Link href={`/register?next=${next}`} className="btn btn-primary flex-1">
          Create an account
        </Link>
        <Link href={`/login?next=${next}`} className="btn btn-secondary flex-1">
          Log in
        </Link>
      </div>
    </div>
  );
}

/** One line showing which account will be used. */
export function MemberLine({ name, email }: { name: string; email: string }) {
  return (
    <p className="rounded-xl bg-paper px-3 py-2 text-sm">
      {"You're buying as "}
      <span className="font-semibold">{name}</span> <span className="text-muted">({email})</span>
    </p>
  );
}