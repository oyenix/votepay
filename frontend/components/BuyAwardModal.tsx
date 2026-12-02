// File: frontend/components/BuyAwardModal.tsx
"use client";

import { AlertTriangle, Clock, CreditCard, Lock, Trophy } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { naira } from "@/lib/format";
import type { Award, AwardBuyResponse } from "@/lib/types";
import { Field, Modal, Spinner } from "./ui";

const PHONE_RE = /^\+?[0-9]{10,15}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BUYER_KEY = "votepay_voter";

interface Props {
  award: Award | null;
  campaignTitle: string;
  onClose: () => void;
}

export function BuyAwardModal({ award, campaignTitle, onClose }: Props) {
  const [winner, setWinner] = useState("");
  const [winnerTouched, setWinnerTouched] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [apiError, setApiError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!award) return;
    setErrors({});
    setApiError("");
    setLoading(false);
    setWinnerTouched(false);
    try {
      const saved = JSON.parse(localStorage.getItem(BUYER_KEY) || "{}");
      setName(saved.name || "");
      setEmail(saved.email || "");
      setPhone(saved.phone || "");
      setWinner(saved.name || "");
    } catch {
      setWinner("");
    }
  }, [award]);

  if (!award) return null;
  const price = Number(award.price_naira);

  function validate() {
    const e: Record<string, string> = {};
    if (winner.trim().length < 2) e.winner = "Enter the winner's name (at least 2 characters).";
    if (name.trim().length < 2) e.name = "Enter your full name (at least 2 characters).";
    if (!EMAIL_RE.test(email.trim())) e.email = "Enter a valid email address.";
    if (phone.trim() && !PHONE_RE.test(phone.trim())) e.phone = "Enter a valid phone number, e.g. +2348012345678.";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    if (!award || !validate()) return;
    setLoading(true);
    setApiError("");
    const buyer = { name: name.trim(), email: email.trim(), phone: phone.trim() };
    try {
      localStorage.setItem(BUYER_KEY, JSON.stringify(buyer));
    } catch {}
    try {
      const res = await api<AwardBuyResponse>(`/awards/${award.id}/buy`, {
        method: "POST",
        body: {
          buyer_name: buyer.name,
          buyer_email: buyer.email,
          buyer_phone: buyer.phone || null,
          winner_name: winner.trim(),
        },
      });
      try {
        sessionStorage.setItem(
          "votepay_last_award",
          JSON.stringify({ tx_ref: res.tx_ref, campaign_id: res.campaign_id, award_title: award.title })
        );
      } catch {}
      window.location.href = res.payment_link;
    } catch (err) {
      setApiError((err as Error).message);
      setLoading(false);
    }
  }

  return (
    <Modal open={!!award} onClose={onClose} title={`Buy ${award.title}`}>
      <div className="flex items-start gap-3 pr-8">
        <span className="flex h-12 w-12 shrink-0 -rotate-6 items-center justify-center rounded-xl border-2 border-ink bg-gold shadow-pop">
          <Trophy className="h-6 w-6" />
        </span>
        <div>
          <h2 className="h3">{award.title}</h2>
          <p className="text-sm text-muted">{campaignTitle}</p>
        </div>
      </div>

      <div className="mt-5 flex items-baseline justify-between rounded-2xl border-2 border-ink bg-white p-4">
        <span className="font-semibold">Price</span>
        <span className="num text-3xl font-extrabold">{naira(price)}</span>
      </div>

      <form onSubmit={submit} noValidate className="mt-6 space-y-5">
        <Field
          label="Winner's name"
          htmlFor="award-winner"
          error={errors.winner}
          helper="This name goes on the award. It can be you or someone else."
        >
          <input
            id="award-winner"
            className={`input ${errors.winner ? "input-error" : ""}`}
            placeholder="e.g. Tunde Bakare"
            value={winner}
            onChange={(e) => {
              setWinner(e.target.value);
              setWinnerTouched(true);
            }}
          />
        </Field>

        <Field label="Your full name" htmlFor="award-name" error={errors.name}>
          <input
            id="award-name"
            autoComplete="name"
            className={`input ${errors.name ? "input-error" : ""}`}
            placeholder="e.g. Amaka Okafor"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (!winnerTouched) setWinner(e.target.value);
            }}
          />
        </Field>
        <Field label="Email address" htmlFor="award-email" error={errors.email} helper="Your receipt will be sent here.">
          <input
            id="award-email"
            type="email"
            autoComplete="email"
            className={`input ${errors.email ? "input-error" : ""}`}
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field label="Phone number (optional)" htmlFor="award-phone" error={errors.phone}>
          <input
            id="award-phone"
            type="tel"
            autoComplete="tel"
            className={`input ${errors.phone ? "input-error" : ""}`}
            placeholder="+2348012345678"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </Field>

        {apiError && (
          <div className="flex items-start gap-2 rounded-xl border-2 border-danger bg-red-50 p-3 text-sm font-semibold text-danger">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            {apiError}
          </div>
        )}

        <p className="flex items-start gap-2 rounded-xl bg-gold/20 px-3 py-2 text-sm font-medium">
          <Clock className="mt-0.5 h-4 w-4 shrink-0" />
          When you continue, this award is held for you for 15 minutes while you pay.
        </p>

        <button type="submit" className="btn btn-primary w-full" disabled={loading}>
          {loading ? (
            <>
              <Spinner className="h-5 w-5" /> Redirecting to payment…
            </>
          ) : (
            <>
              <CreditCard className="h-5 w-5" /> Pay {naira(price)}
            </>
          )}
        </button>
        <p className="flex items-start justify-center gap-1.5 text-center text-xs text-muted">
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Secured by Flutterwave. The award is yours as soon as your payment is confirmed.
        </p>
      </form>
    </Modal>
  );
}