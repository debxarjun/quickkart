"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/browser";
import { errorMessage } from "@/lib/format";
import { googleMapsSearchUrl } from "@/lib/url";
import type { Address } from "@/lib/types";

type AddressForm = { id: string; label: "Home" | "Work" | "Other"; address_line: string; landmark: string; city: string; state: string; pincode: string; latitude: string; longitude: string; is_default: boolean };
type LocationLookup = { mapUrl: string; precision: "premise" | "street" | "area"; source: string };
const emptyForm: AddressForm = { id: "", label: "Home", address_line: "", landmark: "", city: "", state: "", pincode: "", latitude: "", longitude: "", is_default: false };

function fromAddress(address: Address): AddressForm {
  return { id: address.id, label: address.label, address_line: address.address_line, landmark: address.landmark ?? "", city: address.city, state: address.state, pincode: address.pincode, latitude: address.latitude === null ? "" : String(address.latitude), longitude: address.longitude === null ? "" : String(address.longitude), is_default: address.is_default };
}

export function AddressManager({ initialAddresses }: { initialAddresses: Address[] }) {
  const [addresses, setAddresses] = useState(initialAddresses);
  const [form, setForm] = useState<AddressForm | null>(null);
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const [message, setMessage] = useState("");
  const [tone, setTone] = useState<"error" | "success" | "info">("error");
  const [locationLookup, setLocationLookup] = useState<LocationLookup | null>(null);

  const load = async () => {
    const supabase = createClient();
    const { data, error } = await supabase.from("addresses").select("*").order("is_default", { ascending: false }).order("created_at", { ascending: false });
    if (error) { setTone("error"); setMessage(errorMessage(error, "We couldn’t refresh your saved addresses.")); return false; }
    setAddresses((data as Address[] | null) ?? []);
    return true;
  };

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!form) return;
    setMessage("");
    if (!form.address_line.trim() || !form.city.trim() || !form.state.trim() || !/^\d{6}$/.test(form.pincode.trim())) {
      setMessage("Add the street, city, state, and a valid 6-digit PIN code."); setTone("error"); return;
    }
    setBusy(true);
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Please sign in again to save your address.");
      const values = { user_id: user.id, label: form.label, address_line: form.address_line.trim(), landmark: form.landmark.trim() || null, city: form.city.trim(), state: form.state.trim(), pincode: form.pincode.trim(), latitude: form.latitude ? Number(form.latitude) : null, longitude: form.longitude ? Number(form.longitude) : null, is_default: false };
      const query = form.id ? supabase.from("addresses").update(values).eq("id", form.id).eq("user_id", user.id).select("id").single() : supabase.from("addresses").insert(values).select("id").single();
      const { data, error } = await query;
      if (error || !data) throw error ?? new Error("Address wasn’t saved.");
      if (form.is_default) {
        const { error: defaultError } = await supabase.rpc("quickkart_set_default_address", { p_address_id: data.id });
        if (defaultError) throw defaultError;
      }
      const refreshed = await load();
      setForm(null); setLocationLookup(null);
      window.dispatchEvent(new Event("quickkart:address-change"));
      if (refreshed) { setTone("success"); setMessage("Address saved."); }
      else { setTone("error"); setMessage("Address saved, but the saved list could not refresh. Reload this page to see it."); }
    } catch (error) { setTone("error"); setMessage(errorMessage(error, "We couldn’t save this address.")); }
    finally { setBusy(false); }
  };

  const setDefault = async (id: string) => {
    setBusy(true); setMessage("");
    try {
    const { error } = await createClient().rpc("quickkart_set_default_address", { p_address_id: id });
    if (error) { setTone("error"); setMessage(error.message); }
    else {
      const refreshed = await load();
      window.dispatchEvent(new Event("quickkart:address-change"));
      if (refreshed) { setTone("success"); setMessage("Default delivery address updated."); }
      else { setTone("error"); setMessage("Default address updated, but the saved list could not refresh. Reload this page to see it."); }
    }
    } catch (error) { setTone("error"); setMessage(errorMessage(error, "We couldn’t update your default address.")); }
    finally { setBusy(false); }
  };

  const remove = async (address: Address) => {
    setBusy(true); setMessage("");
    try {
    const { error } = await createClient().from("addresses").delete().eq("id", address.id);
    if (error) { setTone("error"); setMessage(error.message); }
    else {
      const refreshed = await load();
      if (form?.id === address.id) setForm(null);
      window.dispatchEvent(new Event("quickkart:address-change"));
      if (refreshed) { setTone("success"); setMessage("Address removed."); }
      else { setTone("error"); setMessage("Address removed, but the saved list could not refresh. Reload this page to see the update."); }
    }
    } catch (error) { setTone("error"); setMessage(errorMessage(error, "We couldn’t remove this address.")); }
    finally { setBusy(false); }
  };

  const detectLocation = () => {
    setMessage("");
    if (!navigator.geolocation) { setTone("error"); setMessage("This browser doesn’t support location lookup. You can enter the address manually."); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      try {
        const response = await fetch(`/api/geocode/reverse?lat=${encodeURIComponent(coords.latitude)}&lon=${encodeURIComponent(coords.longitude)}`);
        const result = await response.json() as { address?: Partial<AddressForm>; error?: string; precision?: LocationLookup["precision"]; source?: string; map_url?: string };
        if (!response.ok || !result.address) throw new Error(result.error ?? "Nearby address details couldn’t be found.");
        setForm((current) => ({ ...(current ?? emptyForm), ...result.address, latitude: String(coords.latitude), longitude: String(coords.longitude) }));
        setLocationLookup({ mapUrl: result.map_url ?? `https://www.google.com/maps/search/?api=1&query=${coords.latitude},${coords.longitude}`, precision: result.precision ?? "area", source: result.source ?? "Map" });
        setTone("info");
        setMessage(result.precision === "premise"
          ? "A nearby building address was found. Check the house, floor, or apartment details before saving."
          : result.precision === "street"
            ? "The street was found. Add your house or apartment number, then review the map pin."
            : "The map found your area but not the exact street address. Add your street and house or apartment number, then review the map pin.");
      } catch (error) { setTone("error"); setMessage(errorMessage(error)); }
      finally { setLocating(false); }
    }, (error) => { setTone("error"); setMessage(error.code === error.PERMISSION_DENIED ? "Location access is blocked for QuickKart. Allow location in your browser’s site settings, then tap Use my current location again." : "We couldn’t get your current location. Try again or enter it manually."); setLocating(false); }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
  };

  return <div>
    {message && <p className={`notice ${tone}`} role="status">{message}</p>}
    {form && <section className="form-card" style={{ marginBottom: 18 }}><div className="page-title-row" style={{ alignItems: "center", marginBottom: 15 }}><div><h2 style={{ margin: 0, fontSize: 18 }}>{form.id ? "Edit address" : "Add an address"}</h2><p>Use an address where you can receive your order. Tap “Use my current location” to let your browser ask for permission and suggest nearby details.</p>{locationLookup && <small style={{ display: "block", marginTop: 3, color: "#849087", fontSize: 10 }}>Nearby details by {locationLookup.source}. <a href={locationLookup.mapUrl} target="_blank" rel="noreferrer">Review this pin in Google Maps ↗</a></small>}</div><button type="button" className="gps-button" onClick={detectLocation} disabled={locating}>{locating ? "Finding nearby details…" : "⌖ Use my current location"}</button></div>
      <form onSubmit={(event) => void save(event)}><div className="form-grid"><div className="field"><label htmlFor="address-label">Save as</label><select id="address-label" value={form.label} onChange={(event) => setForm({ ...form, label: event.target.value as AddressForm["label"] })}><option>Home</option><option>Work</option><option>Other</option></select></div><div className="field"><label htmlFor="address-pincode">PIN code</label><input id="address-pincode" value={form.pincode} onChange={(event) => setForm({ ...form, pincode: event.target.value })} inputMode="numeric" maxLength={6} required placeholder="6 digits" /></div><div className="field full"><label htmlFor="address-line">House / apartment and street</label><input id="address-line" value={form.address_line} onChange={(event) => setForm({ ...form, address_line: event.target.value })} required placeholder="Enter your house number and street" /></div><div className="field"><label htmlFor="address-landmark">Landmark (optional)</label><input id="address-landmark" value={form.landmark} onChange={(event) => setForm({ ...form, landmark: event.target.value })} placeholder="Near a familiar place" /></div><div className="field"><label htmlFor="address-city">City</label><input id="address-city" value={form.city} onChange={(event) => setForm({ ...form, city: event.target.value })} required /></div><div className="field"><label htmlFor="address-state">State</label><input id="address-state" value={form.state} onChange={(event) => setForm({ ...form, state: event.target.value })} required /></div><label className="field" style={{ display: "flex", alignItems: "center", gap: 8, alignSelf: "end", paddingBottom: 12, fontSize: 11 }}><input type="checkbox" style={{ width: 18, minHeight: 18, height: 18, flex: "none", margin: 0, padding: 0, accentColor: "var(--green)" }} checked={form.is_default} onChange={(event) => setForm({ ...form, is_default: event.target.checked })} /> Make this my default address</label></div><div className="form-actions"><button type="button" className="button button-outline" onClick={() => { setForm(null); setLocationLookup(null); }} disabled={busy}>Cancel</button><button className="button button-primary" disabled={busy}>{busy ? "Saving…" : "Save address"}</button></div></form></section>}
    <div className="card-grid">{addresses.map((address) => <article className={`address-card ${address.is_default ? "is-default" : ""}`} key={address.id}><h3>⌖ {address.label}{address.is_default && <span className="default-pill">DEFAULT</span>}</h3><p>{address.address_line}{address.landmark ? ` · ${address.landmark}` : ""}<br />{address.city}, {address.state} {address.pincode}</p><p style={{ marginTop: 6, fontSize: 10 }}><a className="inline-link" href={googleMapsSearchUrl(address)} target="_blank" rel="noreferrer">Open saved address in Google Maps ↗</a></p><div className="address-actions"><button className="text-button" disabled={busy} onClick={() => { setLocationLookup(null); setForm(fromAddress(address)); }}>Edit</button>{!address.is_default && <button className="text-button" disabled={busy} onClick={() => void setDefault(address.id)}>Set default</button>}<button className="text-button danger" disabled={busy} onClick={() => void remove(address)}>Remove</button></div></article>)}
      {!addresses.length && !form && <div className="empty-state" style={{ gridColumn: "1/-1", margin: 0 }}><span>⌖</span><h3>No saved addresses yet</h3><p>Use your current location to find nearby address details, or enter your delivery address manually.</p><div style={{ display: "flex", justifyContent: "center", flexWrap: "wrap", gap: 8, marginTop: 14 }}><button type="button" className="button button-primary" onClick={() => void detectLocation()} disabled={locating}>{locating ? "Finding nearby details…" : "⌖ Use my current location"}</button><button type="button" className="button button-outline" onClick={() => { setLocationLookup(null); setForm({ ...emptyForm }); }} disabled={locating}>Enter address manually</button></div><p className="legal-note" style={{ margin: "12px auto 0", maxWidth: 420 }}>Your browser will ask whether QuickKart can use your location. Nearby details are only saved when you save the address.</p></div>}
      {addresses.length > 0 && !form && <button className="address-card" style={{ minHeight: 150, borderStyle: "dashed", color: "var(--green)", fontWeight: 700, fontSize: 12 }} onClick={() => { setLocationLookup(null); setForm({ ...emptyForm }); }}>＋ Add another address</button>}
    </div>
    <p className="legal-note" style={{ marginTop: 18 }}>GPS can find a nearby street or building, but it can’t reliably detect your flat, floor, or house number. Check the map pin and complete those details before saving.</p>
  </div>;
}
