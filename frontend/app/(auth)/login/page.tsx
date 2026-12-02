"use client";

import { Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { Suspense, useState } from "react";
import { AuthShell } from "@/components/AuthShell";
import { Field, Spinner } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useTitle } from "@/lib/hooks";
import type { TokenResponse } from "@/lib/types";

export default function LoginPage() {
  return (
    <Suspense>
      <AuthShell panelLine="Your contest, counted honestly.">
        <LoginForm />
      </AuthShell>
    </Suspense>
  );
}

function LoginForm() {
  useTitle("Log in · VotePay");
  const { signIn } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) errs.email = "Enter a valid email address.";
    if (!password) errs.password = "Enter your password.";
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setLoading(true);
    setFormError("");
    try {
      const res = await api<TokenResponse>("/auth/login", {
        method: "POST",
        body: { email: email.trim(), password },
      });
      await signIn(res.access_token);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setFormError("Invalid email or password");
      else if (err instanceof ApiError && err.status === 403) setFormError("Account is inactive");
      else setFormError((err as Error).message);
      setLoading(false);
    }
  }

  return (
    <>
      <h1 className="h2">Welcome back</h1>
      <p className="mt-2 text-muted">Log in to manage your campaigns.</p>

      <form onSubmit={submit} noValidate className="mt-8 space-y-5">
        <Field label="Email address" htmlFor="email" error={errors.email}>
          <input
            id="email"
            type="email"
            autoComplete="email"
            className={`input ${errors.email ? "input-error" : ""}`}
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field label="Password" htmlFor="password" error={errors.password}>
          <div className="relative">
            <input
              id="password"
              type={show ? "text" : "password"}
              autoComplete="current-password"
              className={`input pr-12 ${errors.password ? "input-error" : ""}`}
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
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
        </Field>

        {formError && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-danger">{formError}</p>}

        <button type="submit" className="btn btn-primary w-full" disabled={loading}>
          {loading ? (
            <>
              <Spinner className="h-5 w-5" /> Logging in…
            </>
          ) : (
            "Log in"
          )}
        </button>
      </form>

      <p className="mt-8 text-center text-sm text-muted">
        New to VotePay?{" "}
        <Link href="/register" className="font-semibold text-brand-dark hover:underline">
          Create an account
        </Link>
      </p>
    </>
  );
}
