import { createClient } from "@supabase/supabase-js";

const ADMIN_EMAIL = "abhishekguptage@gmail.com";
const TEAM_ID = "team_MxjpoBUwXpCeoPUqf01Y7LXs";

async function verifyAdmin(req, res) {
  const auth = req.headers.authorization || "";
  const jwt = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!jwt) { res.status(401).json({ success: false, message: "Login required" }); return false; }
  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY);
  const { data, error } = await supabase.auth.getUser(jwt);
  if (error || !data.user || data.user.email?.toLowerCase() !== ADMIN_EMAIL) {
    res.status(403).json({ success: false, message: "Admin access denied" }); return false;
  }
  return true;
}

export default async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).json({ success: false, message: "Method not allowed" });
  try {
    if (!(await verifyAdmin(req, res))) return;
    if (!process.env.VERCEL_TOKEN) return res.status(503).json({ success: false, message: "Vercel token is not configured on the server." });
    const url = new URL("https://api.vercel.com/v6/deployments");
    url.searchParams.set("teamId", TEAM_ID);
    url.searchParams.set("limit", "30");
    if (req.query?.projectId) {
      const projectId = String(req.query.projectId);
      if (!projectId.startsWith("prj_")) return res.status(400).json({ success: false, message: "Invalid project ID." });
      url.searchParams.set("projectId", projectId);
    }
    const response = await fetch(url, { headers: { Authorization: "Bearer " + process.env.VERCEL_TOKEN } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return res.status(response.status || 502).json({ success: false, message: data.error?.message || "Could not retrieve deployments." });
    const deployments = (data.deployments || []).map(item => ({
      id: item.uid || item.id || "",
      name: item.name || "",
      url: item.url ? "https://" + item.url : "",
      created: item.created || null,
      state: item.state || "UNKNOWN",
      target: item.target || "preview",
      branch: item.meta?.githubCommitRef || "",
      commit: item.meta?.githubCommitSha || "",
      message: item.meta?.githubCommitMessage || "",
      repository: [item.meta?.githubOrg, item.meta?.githubRepo].filter(Boolean).join("/"),
      inspectorUrl: item.inspectorUrl || ""
    }));
    return res.status(200).json({ success: true, deployments });
  } catch (_) {
    return res.status(500).json({ success: false, message: "Internal server error while loading deployments." });
  }
}
