import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

import { requireShiftImpactSession } from "@/lib/auth/require-session";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const authError = await requireShiftImpactSession();
  if (authError) return authError;

  const campaignId = req.nextUrl.searchParams.get("campaign_id");
  if (!campaignId) return NextResponse.json({ error: "campaign_id required" }, { status: 400 });
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("prediction_accuracy_log")
    .select("*")
    .eq("campaign_id", campaignId)
    .order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data ?? []);
}

export async function POST(req: NextRequest) {
  const authError = await requireShiftImpactSession();
  if (authError) return authError;

  const body = await req.json();
  const { campaign_id, category, prediction_text, predicted_value, unit, prediction_week } = body;
  if (!campaign_id || !category || !prediction_text) {
    return NextResponse.json({ error: "campaign_id, category, prediction_text required" }, { status: 400 });
  }
  const supabase = createAdminClient();
  // Locked at creation — a manually-logged prediction is just as immutable as
  // an auto-snapshotted one. See migration 0081 and PATCH .../[id] for enforcement.
  const { data, error } = await supabase
    .from("prediction_accuracy_log")
    .insert({
      campaign_id,
      category,
      prediction_text,
      predicted_value: predicted_value ?? null,
      unit: unit ?? null,
      prediction_week: prediction_week ?? null,
      verdict: "Pending",
      locked_at: new Date().toISOString(),
    })
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data);
}
