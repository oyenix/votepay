"use client";

import { AlertTriangle, CreditCard, Lock, Minus, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { naira } from "@/lib/format";
import type { Candidate, VoteInitiateResponse } from "@/lib/types";
import { Avatar, Field, Modal, Spinner } from "./ui";

const QUICK = [1, 5, 10, 25, 50, 100];
const PHONE_RE = /^\+?[0-9]{10,15}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VOTER_KEY = "votepay_voter";

interface Props {
  open: boolean;
  onClose: () => void;
  candidate: Candidate | null;
  postTitle: string;
  campaignTitle: string;
  campaignId: string;
  price: number;
}

export function VoteModal({ open, onClose, candidate, postTitle, campaignTitle, campaignId, price }: Props) {
  const [qty, setQty] = useState(1);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [apiError, setApiError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setQty(1);
    setErrors({});
    setApiError("");
    setLoading(false);
    try {
      const saved = JSON.parse(localStorage.getItem(VOTER_KEY) || "{}");
      setName(saved.name || "");
      setEmail(saved.email || "");
      setPhone(saved.phone || "");
    } catch {}
  }, [open]);

  if (!candidate) return null;
  const total = qty * price;

  const setQuantity = (n: number) => setQty(Math.max(1, Math.min(100, Math.floor(n) || 1)));

  function validate() {
    const e: Record<string, string> = {};
    const n = name.trim();
    if (n.length < 2) e.name = "Enter your full name (at least 2 characters).";
    else if (n.length > 160) e.name = "Name is too long.";
    if (!EMAIL_RE.test(email.trim())) e.email = "Enter a valid email address.";
    if (phone.trim() && !PHONE_RE.test(phone.trim())) e.phone = "Enter a valid phone number, e.g. +2348012345678.";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    if (!candidate || !validate()) return;
    setLoading(true);
    setApiError("");
    const voter = { name: name.trim(), email: email.trim(), phone: phone.trim() };
    try {
      localStorage.setItem(VOTER_KEY, JSON.stringify(voter));
    } catch {}

    try {
      const res = await api<VoteInitiateResponse>("/votes/initiate", {
        method: "POST",
        body: {
          campaign_id: campaignId,
          candidate_id: candidate.id,
          vote_quantity: qty,
          voter_name: voter.name,
          voter_email: voter.email,
          voter_phone: voter.phone || null,
        },
      });
      try {
        sessionStorage.setItem(
          "votepay_last_vote",
          JSON.stringify({ tx_ref: res.tx_ref, campaign_id: campaignId, candidate_name: candidate.name })
        );
      } catch {}
      window.location.href = res.payment_link;
    } catch (err) {
      setApiError((err as Error).message);
      setLoading(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={`Vote for ${candidate.name}`}>
      <h2 className="h3 pr-8">Vote for {candidate.name}</h2>
      <p className="mt-1 text-sm text-muted">
        {postTitle} · {campaignTitle}
      </p>

      <div className="mt-5 flex items-center gap-3 rounded-2xl bg-paper p-3">
        <Avatar name={candidate.name} src={candidate.image_url} seed={candidate.id} className="h-12 w-12 rounded-xl text-sm" />
        <span className="font-semibold">{candidate.name}</span>
      </div>

      <form onSubmit={submit} noValidate className="mt-6 space-y-5">
        <div>
          <p className="label">How many votes?</p>
          <div className="flex items-center gap-3">
            <button type="button" aria-label="Fewer votes" className="btn btn-secondary w-12 px-0" onClick={() => setQuantity(qty - 1)} disabled={qty <= 1}>
              <Minus className="h-5 w-5" />
            </button>
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={100}
              aria-label="Number of votes"
              className="input num w-full text-center text-lg font-bold"
              value={qty}
              onChange={(e) => setQuantity(Number(e.target.value))}
            />
            <button type="button" aria-label="More votes" className="btn btn-secondary w-12 px-0" onClick={() => setQuantity(qty + 1)} disabled={qty >= 100}>
              <Plus className="h-5 w-5" />
            </button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {QUICK.map((n) => (
              <button
                type="button"
                key={n}
                onClick={() => setQty(n)}
                className={`num rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors ${
                  qty === n ? "border-brand bg-brand-tint text-brand-dark" : "border-line hover:border-ink/30"
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-line p-4">
          <p className="num text-sm text-muted">
            {qty} × {naira(price)}
          </p>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="font-semibold">Total</span>
            <span className="num text-3xl font-bold">{naira(total)}</span>
          </div>
        </div>

        <Field label="Full name" htmlFor="voter-name" error={errors.name}>
          <input
            id="voter-name"
            className={`input ${errors.name ? "input-error" : ""}`}
            placeholder="e.g. Amaka Okafor"
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field label="Email address" htmlFor="voter-email" error={errors.email} helper="Your receipt will be sent here.">
          <input
            id="voter-email"
            type="email"
            className={`input ${errors.email ? "input-error" : ""}`}
            placeholder="you@example.com"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field label="Phone number (optional)" htmlFor="voter-phone" error={errors.phone}>
          <input
            id="voter-phone"
            type="tel"
            className={`input ${errors.phone ? "input-error" : ""}`}
            placeholder="+2348012345678"
            autoComplete="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </Field>

        {apiError && (
          <div className="flex items-start gap-2 rounded-xl border border-danger/30 bg-red-50 p-3 text-sm text-danger">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            {apiError}
          </div>
        )}

        <button type="submit" className="btn btn-primary w-full" disabled={loading}>
          {loading ? (
            <>
              <Spinner className="h-5 w-5" /> Redirecting to payment…
            </>
          ) : (
            <>
              <CreditCard className="h-5 w-5" /> Pay {naira(total)}
            </>
          )}
        </button>
        <p className="flex items-start justify-center gap-1.5 text-center text-xs text-muted">
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Secured by Flutterwave. Your vote is counted after your payment is confirmed.
        </p>
      </form>
    </Modal>
  );
}
