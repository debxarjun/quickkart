import type { Metadata } from "next";
import { AddressManager } from "@/app/addresses/address-manager";
import { requireUser } from "@/lib/auth";
import type { Address } from "@/lib/types";

export const metadata: Metadata = { title: "Delivery addresses" };
export const dynamic = "force-dynamic";

export default async function AddressesPage() {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.from("addresses").select("*").order("is_default", { ascending: false }).order("created_at", { ascending: false });
  if (error) throw error;
  return <div className="page-shell"><div className="page-title-row"><div><span className="eyebrow">RIGHT WHERE YOU NEED US</span><h1>Delivery addresses.</h1><p>Save a few familiar places so your next basket is even easier.</p></div></div><AddressManager initialAddresses={(data as Address[] | null) ?? []} /></div>;
}
