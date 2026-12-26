"use client";

import { useRouter } from "next/navigation";
import { useState, type SubmitEvent } from "react";
import { api } from "./api";
import { ProfileFields, readProfile } from "./profile-fields";

export function AuthForm() {
  const router = useRouter();
  const [mode, setMode] = useState<"signup" | "login">("signup");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const login = { email: f.get("email"), password: f.get("password") };
    setBusy(true);
    setError("");
    try {
      await api(`/api/auth/${mode}`, "POST", mode === "login" ? login : { ...login, ...readProfile(form) });
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto grid min-h-dvh max-w-5xl items-center gap-10 px-4 py-10 md:grid-cols-[1fr_26rem]">
      <div>
        <p className="font-display text-xl font-bold text-leaf">Twiggy</p>
        <h1 className="mt-4 text-5xl leading-[1.05] font-bold sm:text-6xl">Say what you feel like eating.</h1>
        <p className="mt-4 max-w-md text-lg text-muted">
          Genie finds it, checks it against your diet and allergens, and orders only after you say yes.
        </p>
        <p className="mt-8 w-fit max-w-md rounded-2xl rounded-bl-sm bg-turmeric-soft px-5 py-3 text-lg">
          Something spicy under ₹300, here in 30 minutes, no peanuts.
        </p>
      </div>
      <form onSubmit={submit} className="space-y-4 rounded-2xl border border-line bg-card p-6">
        <h2 className="text-2xl font-bold">{mode === "signup" ? "Create your account" : "Log in"}</h2>
        <label className="block">
          <span className="font-semibold">Email</span>
          <input name="email" type="email" required autoComplete="email" className="field" />
        </label>
        <label className="block">
          <span className="font-semibold">Password</span>
          <input name="password" type="password" required minLength={mode === "signup" ? 8 : 1}
            autoComplete={mode === "signup" ? "new-password" : "current-password"} className="field" />
        </label>
        {mode === "signup" && <ProfileFields />}
        {error && <p role="alert" className="font-semibold text-chilli">{error}</p>}
        <button className="btn w-full" disabled={busy}>{mode === "signup" ? "Create account" : "Log in"}</button>
        <button type="button" className="w-full text-leaf underline" onClick={() => { setMode(mode === "signup" ? "login" : "signup"); setError(""); }}>
          {mode === "signup" ? "I already have an account" : "I need an account"}
        </button>
      </form>
    </main>
  );
}
