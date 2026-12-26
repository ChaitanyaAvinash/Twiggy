import { CITIES } from "@/lib/commerce/geo";
import { LABELLED_ALLERGENS } from "@/lib/commerce/guardrails";
import type { User } from "@/lib/commerce/types";

const DIET_LABELS = { veg: "Vegetarian", eggetarian: "Vegetarian and egg", nonveg: "Non-vegetarian", jain: "Jain" };

/** Shared by sign-up and profile editing. Read back with readProfile. */
export function ProfileFields({ user }: { user?: User }) {
  const other = user?.allergens.filter((a) => !(LABELLED_ALLERGENS as readonly string[]).includes(a)).join(", ");
  return (
    <>
      <label className="block">
        <span className="font-semibold">Name</span>
        <input name="name" required maxLength={60} autoComplete="name" defaultValue={user?.name} className="field" />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="font-semibold">City</span>
          <select name="city" defaultValue={user?.city ?? "Bengaluru"} className="field">
            {Object.keys(CITIES).map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="font-semibold">Diet</span>
          <select name="diet" defaultValue={user?.diet ?? "veg"} className="field">
            {Object.entries(DIET_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
      </div>
      <label className="block">
        <span className="font-semibold">Delivery address</span>
        <input name="address" maxLength={200} autoComplete="street-address" defaultValue={user?.address} placeholder="Flat, street, area" required minLength={3} className="field" />
      </label>
      <fieldset>
        <legend className="font-semibold">Never serve me</legend>
        <div className="mt-1 flex flex-wrap gap-2">
          {LABELLED_ALLERGENS.map((a) => (
            <label key={a} className="cursor-pointer rounded-lg border border-line bg-card px-3 py-1 has-checked:border-chilli has-checked:bg-chilli has-checked:text-white has-focus-visible:outline-2">
              <input type="checkbox" name="allergens" value={a} defaultChecked={user?.allergens.includes(a)} className="sr-only" />
              {a.replace("_", " ")}
            </label>
          ))}
        </div>
        <input name="other_allergens" aria-label="Other allergens" defaultValue={other} placeholder="Others, separated by commas" className="field mt-2" />
      </fieldset>
      <label className="block">
        <span className="font-semibold">Usual budget per order</span>
        <input name="budget" type="number" min={1} max={100000} defaultValue={user?.budget ?? ""} placeholder="₹ (optional)" className="field" />
        <span className="text-sm text-muted">Genie asks a second time before going above it.</span>
      </label>
    </>
  );
}

export function readProfile(form: HTMLFormElement) {
  const f = new FormData(form);
  return {
    name: f.get("name"),
    city: f.get("city"),
    diet: f.get("diet"),
    address: f.get("address"),
    allergens: [...f.getAll("allergens"), ...String(f.get("other_allergens") ?? "").split(",").map((s) => s.trim()).filter(Boolean)],
    budget: f.get("budget") ? Number(f.get("budget")) : null,
  };
}
