// File: frontend/app/dashboard/layout.tsx
"use client";

import { Gavel, Landmark, LayoutDashboard, LogOut, PlusCircle, User } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { NotificationBell, NotificationsProvider } from "@/components/Notifications";
import { Avatar, Logo, Spinner } from "@/components/ui";
import { getToken } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { firstName } from "@/lib/format";
import { useTitle } from "@/lib/hooks";

const NAV = [
  { href: "/dashboard", label: "Overview", short: "Overview", icon: LayoutDashboard },
  { href: "/dashboard/new", label: "New campaign", short: "New", icon: PlusCircle },
  { href: "/dashboard/bids", label: "My bids & awards", short: "My bids", icon: Gavel },
  { href: "/dashboard/account", label: "Account", short: "Account", icon: User },
];
// Only shown to the VotePay owner (emails in the backend's PLATFORM_ADMIN_EMAILS).
const PLATFORM_LINK = { href: "/dashboard/platform", label: "Platform earnings", short: "Platform", icon: Landmark };

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, signOut } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  useTitle("Dashboard · VotePay");

  useEffect(() => {
    if (!loading && (!user || !getToken())) {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    }
  }, [loading, user, router, pathname]);

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner className="h-8 w-8 text-brand" />
      </div>
    );
  }

  const nav = user.is_platform_admin ? [...NAV, PLATFORM_LINK] : NAV;

  const isActive = (href: string) =>
    href === "/dashboard" ? pathname === "/dashboard" || pathname.startsWith("/dashboard/campaigns") : pathname.startsWith(href);

  function logout() {
    signOut();
    router.replace("/login");
  }

  return (
    <NotificationsProvider>
    <div className="min-h-screen lg:pl-[260px]">
      {/* Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[260px] flex-col bg-ink p-5 text-white lg:flex">
        <div className="flex items-center justify-between px-2 py-2">
          <Logo light href="/dashboard" />
          <NotificationBell dark />
        </div>
        <nav className="mt-10 space-y-1">
          {nav.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-medium transition-colors ${
                isActive(n.href) ? "bg-white/10 text-white" : "text-white/60 hover:bg-white/5 hover:text-white"
              }`}
            >
              <n.icon className={`h-5 w-5 ${isActive(n.href) ? "text-brand" : ""}`} />
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto border-t border-white/10 pt-5">
          <div className="flex items-center gap-3 px-2">
            <Avatar name={user.full_name} seed={user.id} className="h-10 w-10 shrink-0 rounded-full text-sm" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{user.full_name}</p>
              <p className="truncate text-xs text-white/50">{user.email}</p>
            </div>
          </div>
          <button onClick={logout} className="mt-4 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-medium text-white/60 hover:bg-white/5 hover:text-white">
            <LogOut className="h-5 w-5" /> Log out
          </button>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-40 flex h-16 items-center justify-between border-b border-line bg-white/90 px-5 backdrop-blur lg:hidden">
        <Logo href="/dashboard" />
        <div className="flex items-center gap-3">
          <NotificationBell />
          <Link href="/dashboard/account" aria-label="Account">
            <Avatar name={user.full_name} seed={user.id} className="h-9 w-9 rounded-full text-xs" />
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-[1100px] px-5 pb-28 pt-8 animate-fadeIn md:px-8 lg:pb-12 lg:pt-10">
        <p className="mb-2 text-muted">Hi, {firstName(user.full_name)} 👋</p>
        {children}
      </main>

      {/* Mobile bottom tabs */}
      <nav
        className={`fixed inset-x-0 bottom-0 z-40 grid border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden ${
          nav.length === 5 ? "grid-cols-5" : nav.length === 4 ? "grid-cols-4" : "grid-cols-3"
        }`}
      >
        {nav.map((n) => (
          <Link
            key={n.href}
            href={n.href}
            className={`flex flex-col items-center gap-1 py-2.5 text-xs font-semibold ${isActive(n.href) ? "text-brand-dark" : "text-muted"}`}
          >
            <n.icon className="h-5 w-5" />
            {n.short}
          </Link>
        ))}
      </nav>
    </div>
    </NotificationsProvider>
  );
}