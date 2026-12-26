"use client";

import { useRouter } from "next/navigation";
import { useState, type SubmitEvent } from "react";
import { api } from "./api";
import { DishArt } from "./art";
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
    <main className="grid min-h-dvh lg:grid-cols-2">
      <div className="relative overflow-hidden bg-turmeric px-6 py-10 sm:px-12 lg:h-dvh lg:py-16">
        <p className="font-display text-3xl font-bold text-leaf">Twiggy</p>
        <h1 className="mt-6 max-w-lg text-5xl leading-[1.05] font-bold sm:text-6xl">Say what you feel like eating.</h1>
        <p className="mt-4 max-w-md text-xl">
          Browse restaurants, or let Genie find it, check it against your diet and allergens, and order when you say yes.
        </p>
        <div aria-hidden className="hidden lg:block">
          <DishArt name="Veg Dum Biryani" className="absolute bottom-10 left-1/3 w-72" />
          <DishArt name="Masala Dosa" className="absolute -bottom-16 -left-14 w-72" />
          <DishArt name="Hakka Noodles" className="absolute -right-16 bottom-32 w-64" />
          <DishArt name="Gulab Jamun" className="absolute right-20 -bottom-14 w-44" />
        </div>
      </div>
      <form onSubmit={submit} className="mx-auto w-full max-w-lg space-y-4 self-center px-6 py-10">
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
