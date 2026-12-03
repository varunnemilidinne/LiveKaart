import { NextRequest, NextResponse } from "next/server";

const API = process.env.BACKEND_URL ?? "https://api.livekaart.com";
const SECRET = process.env.CRON_SECRET ?? "";

export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization") ?? "";
  if (!SECRET || auth !== `Bearer ${SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const res = await fetch(`${API}/agents/price-monitor`, {
    method: "POST",
    headers: { Authorization: `Bearer ${SECRET}` },
  });
  const data = await res.json();
  return NextResponse.json(data);
}
