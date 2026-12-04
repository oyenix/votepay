// File: frontend/app/dashboard/new/page.tsx
"use client";

import { Gavel, Trophy, Vote } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ImagePicker } from "@/components/ImagePicker";
import { useToast } from "@/components/Toast";
import { Field, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { fromLocalInput, naira } from "@/lib/format";
import type { Campaign, CampaignType } from "@/lib/types";

const MIN_VOTE_PRICE = 50;

// "auction" is an award-sales campaign whose awards are sold by bidding.
type Choice = CampaignType | "auction";

const TYPES: { key: Choice; title: string; text: string; icon: typeof Vote; bg: string }[] = [
  {
    key: "voting",
    title: "Voting",
    text: "People pay per vote for candidates. Most votes wins.",
    icon: Vote,
    bg: "bg-brand",
  },
  {
    key: "awards",
    title: "Award sales",
    text: "Each award has a price. The first person to pay wins it.",
    icon: Trophy,
    bg: "bg-gold",
  },
  {
    key: "auction",
    title: "Auction",
    text: "People bid on awards. The highest bid wins when the campaign ends.",
    icon: Gavel,
    bg: "bg-sky",
  },
];

export default function NewCampaignPage() {
  const router = useRouter();
  const toast = useToast();
  const [type, setType] = useState<Choice>("voting");
  const [form, setForm] = useState({ title: "", description: "", price: "", starts: "", ends: "" });
  const [cover, setCover] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [loading, setLoading] = useState(false);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm({ ...form, [k]: e.target.value });

  const priceNum = Number(form.price);
  const validPrice = form.price !== "" && !Number.isNaN(priceNum) && priceNum > 0;

  function validate() {
    const e: Record<string, string> = {};
    const t = form.title.trim();
    if (t.length < 3) e.title = "Title must be at least 3 characters.";
    else if (t.length > 200) e.title = "Title must be 200 characters or fewer.";
    if (form.description.length > 2000) e.description = "Description must be 2000 characters or fewer.";
    if (type === "voting") {
      if (!validPrice) e.price = "Enter a price per vote.";
      else if (priceNum < MIN_VOTE_PRICE) e.price = `Minimum vote price is ${naira(MIN_VOTE_PRICE)}`;
      else if (!/^\d+(\.\d{1,2})?$/.test(form.price.trim())) e.price = "Use at most 2 decimal places.";
    }
    if (!form.starts) e.starts = "Pick when the campaign opens.";
    if (!form.ends) e.ends = "Pick when the campaign closes.";
    else if (new Date(form.ends) <= new Date()) e.ends = "End date must be in the future";
    else if (form.starts && new Date(form.ends) <= new Date(form.starts)) e.ends = "End date must be after the start date";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    if (!validate()) return;
    setLoading(true);
    setFormError("");
    try {
      const c = await api<Campaign>("/campaigns", {
        method: "POST",
        auth: true,
        body: {
          title: form.title.trim(),
          description: form.description.trim() || null,
          campaign_type: type === "voting" ? "voting" : "awards",
          cover_image_url: cover.trim() || null,
          vote_price_naira: type === "voting" ? Number(priceNum.toFixed(2)) : null,
          starts_at: fromLocalInput(form.starts),
          ends_at: fromLocalInput(form.ends),
        },
      });
      toast(type === "voting" ? "Campaign created. Now add your positions." : "Campaign created. Now add your awards.");
      router.push(
        `/dashboard/campaigns/${c.id}?tab=${type === "voting" ? "candidates" : "awards"}${type === "auction" ? "&bidding=1" : ""}`
      );
    } catch (err) {
      setFormError((err as Error).message);
      setLoading(false);
    }
  }

  return (
    <div className="max-w-[720px]">
      <h1 className="h2">Create a campaign</h1>
      <p className="mt-2 text-muted">
        {type === "voting"
          ? "You can add positions and candidates after this step."
          : type === "auction"
            ? "You can add awards and their minimum bids after this step."
            : "You can add awards and prices after this step."}
      </p>

      <form onSubmit={submit} noValidate className="card mt-8 space-y-6 p-6 md:p-8">
        <fieldset>
          <legend className="label">What kind of campaign?</legend>
          <div className="grid gap-3 sm:grid-cols-3">
            {TYPES.map((t) => {
              const active = type === t.key;
              return (
                <label
                  key={t.key}
                  className={`flex cursor-pointer gap-3 rounded-2xl border-2 border-ink p-4 transition-all ${
                    active ? `${t.bg} -translate-x-0.5 -translate-y-0.5 shadow-pop` : "bg-white hover:bg-paper"
                  }`}
                >
                  <input
                    type="radio"
                    name="campaign-type"
                    value={t.key}
                    checked={active}
                    onChange={() => setType(t.key)}
                    className="sr-only"
                  />
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-ink bg-white">
                    <t.icon className="h-5 w-5" />
                  </span>
                  <span>
                    <span className="block font-display text-lg font-extrabold">{t.title}</span>
                    <span className="block text-sm font-medium text-ink/75">{t.text}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <Field label="Campaign title" htmlFor="title" error={errors.title}>
          <input id="title" className={`input ${errors.title ? "input-error" : ""}`} placeholder="e.g. Campus Queen 2026" value={form.title} onChange={set("title")} />
        </Field>

        <Field
          label="Description (optional)"
          htmlFor="description"
          error={errors.description}
          helper={<span className="num block text-right">{form.description.length} / 2000</span>}
        >
          <textarea
            id="description"
            maxLength={2000}
            className={`input ${errors.description ? "input-error" : ""}`}
            placeholder="Tell voters what this contest is about…"
            value={form.description}
            onChange={set("description")}
          />
        </Field>

        <Field
          label="Cover image (optional)"
          htmlFor="cover"
          helper="Shown at the top of your campaign page and when you share the link on WhatsApp, X or Instagram."
        >
          <ImagePicker value={cover} onChange={setCover} />
        </Field>

        {type === "voting" && (
          <>
        <Field
          label="Price per vote (₦)"
          htmlFor="price"
          error={errors.price}
          helper={`Minimum ${naira(MIN_VOTE_PRICE)}. You keep 90% of every payment.`}
        >
          <div className="relative">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-semibold text-muted">₦</span>
            <input
              id="price"
              type="number"
              inputMode="decimal"
              min={MIN_VOTE_PRICE}
              step="0.01"
              className={`input num pl-9 ${errors.price ? "input-error" : ""}`}
              placeholder="100.00"
              value={form.price}
              onChange={set("price")}
            />
          </div>
        </Field>
        {validPrice && priceNum >= MIN_VOTE_PRICE && (
          <p className="-mt-2 rounded-xl bg-brand-tint px-4 py-3 text-sm font-medium text-brand-dark">
            Voters pay {naira(priceNum)} per vote · you earn {naira(priceNum * 0.9)}
          </p>
        )}
          </>
        )}
        {type === "awards" && (
          <p className="rounded-2xl border-2 border-dashed border-ink/30 bg-paper px-4 py-3 text-sm font-medium">
            You&apos;ll set a price for each award on the next screen. You keep 90% of every sale.
          </p>
        )}
        {type === "auction" && (
          <p className="rounded-2xl border-2 border-dashed border-ink/30 bg-paper px-4 py-3 text-sm font-medium">
            You&apos;ll set a minimum bid for each award on the next screen. Bidders pay a 70% deposit on their first bid. When
            the campaign ends, the highest bidder has 48 hours to pay the rest. You keep 90% of the winning bid.
          </p>
        )}

        <div className="grid gap-6 md:grid-cols-2">
          <Field label="Start date & time" htmlFor="starts" error={errors.starts} helper="The campaign opens automatically at this time.">
            <input id="starts" type="datetime-local" className={`input ${errors.starts ? "input-error" : ""}`} value={form.starts} onChange={set("starts")} />
          </Field>
          <Field label="End date & time" htmlFor="ends" error={errors.ends} helper="It closes automatically, and the results become final.">
            <input id="ends" type="datetime-local" className={`input ${errors.ends ? "input-error" : ""}`} value={form.ends} onChange={set("ends")} />
          </Field>
        </div>

        {formError && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-danger">{formError}</p>}

        <div className="flex flex-col-reverse gap-3 border-t border-line pt-6 sm:flex-row sm:justify-end">
          <Link href="/dashboard" className="btn btn-secondary">
            Cancel
          </Link>
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? (
              <>
                <Spinner className="h-5 w-5" /> Creating…
              </>
            ) : (
              "Create campaign"
            )}
          </button>
        </div>
      </form>
    </div>
  );
}