"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { User } from "@/lib/commerce/types";
import { api, rupees } from "./api";
import { Browse } from "./browse";
import type { Cart } from "./cards";
import { CartPanel } from "./cart-panel";
import { Chat } from "./chat";
import { MenuView } from "./menu";
import { Orders } from "./orders";
import { Settings } from "./settings";

/** Views live in the URL hash, so the back button works and the chat survives moving around. */
function useHash() {
  return useSyncExternalStore(
    (changed) => {
      addEventListener("hashchange", changed);
      return () => removeEventListener("hashchange", changed);
    },
    () => location.hash || "#/",
    () => "#/",
  );
}

const TABS = [["#/", "Restaurants"], ["#/genie", "Ask Genie"], ["#/orders", "Orders"]] as const;

export function Shop({ initialUser }: { initialUser: User }) {
  const router = useRouter();
  const hash = useHash();
  const [user, setUser] = useState(initialUser);
  const [settings, setSettings] = useState(false);
  const [cart, setCart] = useState<Cart | null>(null);
  const { messages, sendMessage, status, error, stop } = useChat({ transport: new DefaultChatTransport({ api: "/api/chat" }) });
  const busy = status === "submitted" || status === "streaming";

  // Reload the cart each time a tool call finishes, so it follows the agent live.
  const finished = messages.reduce((n, m) => n + m.parts.filter((p) => p.type === "dynamic-tool" && p.state === "output-available").length, 0);
  const loadCart = useCallback(() => api<Cart>("/api/cart").then(setCart).catch(() => {}), []);
  useEffect(() => void loadCart(), [loadCart, finished, user]);

  const ask = (text: string) => {
    location.hash = "#/genie";
    if (!busy) void sendMessage({ text });
  };
  const restaurant = hash.match(/^#\/r\/(\w+)/)?.[1];
  const current = restaurant ? "#/" : hash;
  const count = cart?.item_count ?? 0;

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex items-center gap-x-6 border-b border-line bg-card px-4 py-3 sm:px-8">
        <a href="#/" className="font-display text-3xl leading-none font-bold text-leaf">Twiggy</a>
        <button onClick={() => setSettings(true)} className="min-w-0 flex-1 text-left leading-tight">
          <span className="block truncate font-semibold">{user.address}</span>
          <span className="block truncate text-sm text-muted">{user.diet}{user.allergens.length ? `, no ${user.allergens.join(", ").replaceAll("_", " ")}` : ""}. <span className="text-leaf underline">Edit profile</span></span>
        </button>
        <nav aria-label="Main" className="hidden gap-1 md:flex">
          {TABS.map(([href, label]) => (
            <a key={href} href={href} aria-current={current === href ? "page" : undefined}
              className={`rounded-lg px-3 py-2 font-semibold ${current === href ? "bg-leaf-soft text-leaf" : "hover:bg-paper"}`}>{label}</a>
          ))}
        </nav>
        <button className="underline" onClick={() => api("/api/auth/logout", "POST").then(() => router.refresh())}>Log out</button>
      </header>

      <div className="grid min-h-0 flex-1 lg:grid-cols-[1fr_23rem]">
        <main key={restaurant ?? current} className="min-h-0 overflow-y-auto">
          {hash === "#/cart" ? <div className="p-5 lg:hidden"><CartPanel cart={cart} locked={busy} onCart={setCart} onPlaced={() => { void loadCart(); location.hash = "#/orders"; }} /></div>
            : restaurant ? <MenuView id={restaurant} cart={cart} onCart={setCart} />
            : hash === "#/genie" ? <Chat messages={messages} busy={busy} waiting={status === "submitted"} error={error} onSend={ask} onStop={() => void stop()} />
            : hash === "#/orders" ? <Orders />
            : <Browse user={user} onAsk={ask} />}
        </main>
        <aside aria-label="Cart" className="hidden overflow-y-auto border-l border-line bg-card p-5 lg:block">
          <CartPanel cart={cart} locked={busy} onCart={setCart} onPlaced={() => { void loadCart(); location.hash = "#/orders"; }} />
        </aside>
      </div>

      <nav aria-label="Main, mobile" className="grid grid-cols-4 border-t border-line bg-card text-center font-semibold lg:hidden">
        {[...TABS, ["#/cart", count ? `Cart ${rupees(cart!.total)}` : "Cart"] as const].map(([href, label]) => (
          <a key={href} href={href} aria-current={current === href ? "page" : undefined}
            className={`px-1 py-3 text-sm ${current === href ? "bg-leaf text-white" : href === "#/cart" && count ? "bg-turmeric" : ""}`}>{label}</a>
        ))}
      </nav>
      {settings && <Settings user={user} onSaved={setUser} onClose={() => setSettings(false)} />}
    </div>
  );
}
