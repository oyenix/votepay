"use client";

import { Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { Suspense, useState } from "react";
import { AuthShell, PasswordStrength } from "@/components/AuthShell";
import { Field, Spinner } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useTitle } from "@/lib/hooks";
import type { TokenResponse } from "@/lib/types";

export default function RegisterPage() {
  return (
    <Suspense>
      <AuthShell panelLine="Start collecting votes in minutes.">
        <RegisterForm />
      </AuthShell>
    </Suspense>
  );
}

function RegisterForm() {
  useTitle("Create account · VotePay");
  const { signIn } = useAuth();
  const [form, setForm] = useState({ full_name: "", email: "", phone: "", password: "" });
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [loading, setLoading] = useState(false);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  function validate() {
    const e: Record<string, string> = {};
    const name = form.full_name.trim();
    if (name.length < 2) e.full_name = "Enter your full name (at least 2 characters).";
    else if (name.length > 120) e.full_name = "Name must be 120 characters or fewer.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) e.email = "Enter a valid email address.";
    if (form.phone.trim() && !/^\+?[0-9]{10,15}$/.test(form.phone.trim()))
      e.phone = "Enter a valid phone number, e.g. +2348012345678.";
    if (form.password.length < 8) e.password = "Password must be at least 8 characters.";
    else if (form.password.length > 128) e.password = "Password must be 128 characters or fewer.";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    if (!validate()) return;
    setLoading(true);
    setFormError("");
    try {
      const res = await api<TokenResponse>("/auth/register", {
        method: "POST",
        body: {
          full_name: form.full_name.trim(),
          email: form.email.trim(),
          phone: form.phone.trim() || null,
          password: form.password,
        },
      });
      await signIn(res.access_token);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) setErrors({ email: "An account with that email already exists" });
      else setFormError((err as Error).message);
      setLoading(false);
    }
  }

  return (
    <>
      <h1 className="h2">Create your organizer account</h1>
      <p className="mt-2 text-muted">It&apos;s free. You only pay 10% when votes come in.</p>

      <form onSubmit={submit} noValidate className="mt-8 space-y-5">
        <Field label="Full name" htmlFor="full_name" error={errors.full_name}>
          <input id="full_name" autoComplete="name" className={`input ${errors.full_name ? "input-error" : ""}`} placeholder="Amaka Okafor" value={form.full_name} onChange={set("full_name")} />
        </Field>
        <Field label="Email address" htmlFor="email" error={errors.email}>
          <input id="email" type="email" autoComplete="email" className={`input ${errors.email ? "input-error" : ""}`} placeholder="you@example.com" value={form.email} onChange={set("email")} />
        </Field>
        <Field label="Phone number (optional)" htmlFor="phone" error={errors.phone}>
          <input id="phone" type="tel" autoComplete="tel" className={`input ${errors.phone ? "input-error" : ""}`} placeholder="+2348012345678" value={form.phone} onChange={set("phone")} />
        </Field>
        <Field label="Password" htmlFor="password" error={errors.password}>
          <div className="relative">
            <input
              id="password"
              type={show ? "text" : "password"}
              autoComplete="new-password"
              className={`input pr-12 ${errors.password ? "input-error" : ""}`}
              placeholder="At least 8 characters"
              value={form.password}
              onChange={set("password")}
            />
            <button
              type="button"
              aria-label={show ? "Hide password" : "Show password"}
              onClick={() => setShow(!show)}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted hover:text-ink"
            >
              {show ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
            </button>
          </div>
          <PasswordStrength value={form.password} />
        </Field>

        <p className="text-xs text-muted">By creating an account you agree to our Terms and Privacy Policy.</p>

        {formError && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-danger">{formError}</p>}

        <button type="submit" className="btn btn-primary w-full" disabled={loading}>
          {loading ? (
            <>
              <Spinner className="h-5 w-5" /> Creating account…
            </>
          ) : (
            "Create account"
          )}
        </button>
      </form>

      <p className="mt-8 text-center text-sm text-muted">
        Already have an account?{" "}
        <Link href="/login" className="font-semibold text-brand-dark hover:underline">
          Log in
        </Link>
      </p>
    </>
  );
}
