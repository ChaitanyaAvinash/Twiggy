"use client";

import { useEffect, useRef, useState, type SubmitEvent } from "react";
import type { User } from "@/lib/commerce/types";
import { api } from "./api";
import { ProfileFields, readProfile } from "./profile-fields";

type Token = { id: string; label: string; expires_at: string };

export function Settings({ user, onSaved, onClose }: { user: User; onSaved: (u: User) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const [fresh, setFresh] = useState("");
  const [tokens, setTokens] = useState<Token[]>([]);
  const load = () => api<{ tokens: Token[] }>("/api/tokens").then((r) => setTokens(r.tokens)).catch((e) => setError(e.message));

  useEffect(() => {
    dialog.current?.showModal();
    void load();
  }, []);

  async function save(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    try {
      onSaved((await api<{ user: User }>("/api/me", "PATCH", readProfile(e.currentTarget))).user);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    }
  }
  async function create() {
    setFresh((await api<{ token: string }>("/api/tokens", "POST", { label: "MCP client" })).token);
    void load();
  }

  const config = fresh && JSON.stringify(
    { mcpServers: { twiggy: { url: `${location.origin}/mcp`, headers: { Authorization: `Bearer ${fresh}` } } } }, null, 2);
  return (
    <dialog ref={dialog} onClose={onClose} className="m-auto w-full max-w-lg rounded-2xl bg-paper p-6 text-ink backdrop:bg-ink/50">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-2xl font-bold">Profile</h2>
        <button className="btn-quiet" onClick={() => dialog.current?.close()}>Close</button>
      </div>
      <form onSubmit={save} className="space-y-4">
        <ProfileFields user={user} />
        {error && <p role="alert" className="font-semibold text-chilli">{error}</p>}
        <button className="btn">Save profile</button>
      </form>
      <h2 className="mt-8 text-2xl font-bold">Use Twiggy in other assistants</h2>
      <p className="text-muted">Create a token and paste this into Cursor or any MCP client. Anyone with the token can order as you.</p>
      {config && (
        <>
          <pre className="mt-2 overflow-auto rounded-lg border border-line bg-card p-3 text-xs">{config}</pre>
          <p className="text-sm text-muted">Copy it now. It is not shown again.</p>
        </>
      )}
      <button className="btn-quiet mt-3" onClick={() => create().catch((e) => setError(e.message))}>Create token</button>
      <ul className="mt-3 divide-y divide-line">
        {tokens.map((t) => (
          <li key={t.id} className="flex items-center justify-between py-2">
            <span>{t.label}, valid until {new Date(t.expires_at).toLocaleDateString("en-IN")}</span>
            <button className="text-chilli underline" onClick={() => api("/api/tokens", "DELETE", { id: t.id }).then(load)}>Revoke</button>
          </li>
        ))}
      </ul>
    </dialog>
  );
}
