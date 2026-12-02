"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { Avatar } from "@/components/ui";
import { useAuth } from "@/lib/auth";

export default function AccountPage() {
  const { user, signOut } = useAuth();
  const router = useRouter();
  if (!user) return null;

  const rows = [
    { label: "Full name", value: user.full_name },
    { label: "Email", value: user.email },
    { label: "Phone", value: user.phone || "Not added" },
  ];

  return (
    <div className="max-w-[640px]">
      <h1 className="h2">Account</h1>

      <div className="card mt-8 p-6 md:p-8">
        <div className="flex items-center gap-4">
          <Avatar name={user.full_name} seed={user.id} className="h-16 w-16 rounded-2xl text-xl" />
          <div className="min-w-0">
            <p className="truncate font-display text-xl font-semibold">{user.full_name}</p>
            <p className="truncate text-sm text-muted">{user.email}</p>
          </div>
        </div>

        <dl className="mt-8 divide-y divide-line border-t border-line">
          {rows.map((r) => (
            <div key={r.label} className="flex flex-col gap-1 py-4 sm:flex-row sm:items-center sm:justify-between">
              <dt className="text-sm text-muted">{r.label}</dt>
              <dd className="font-medium">{r.value}</dd>
            </div>
          ))}
          <div className="flex items-center justify-between py-4">
            <dt className="text-sm text-muted">Status</dt>
            <dd>
              <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${user.is_active ? "bg-brand-tint text-brand-dark" : "bg-red-50 text-danger"}`}>
                {user.is_active ? "Active" : "Inactive"}
              </span>
            </dd>
          </div>
        </dl>

        <button
          className="btn btn-danger-outline mt-6 w-full sm:w-auto"
          onClick={() => {
            signOut();
            router.replace("/login");
          }}
        >
          <LogOut className="h-5 w-5" /> Log out
        </button>
      </div>
    </div>
  );
}
