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

async function vercelRequest(path) {
  return fetch("https://api.vercel.com" + path, {
    headers: { Authorization: `Bearer ${process.env.VERCEL_TOKEN}`, "Content-Type": "application/json" }
  });
}

export default async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).json({ success: false, message: "Method not allowed" });
  try {
    if (!(await verifyAdmin(req, res))) return;
    if (!process.env.VERCEL_TOKEN) return res.status(503).json({ success: false, message: "Vercel token is not configured on the server." });
    const response = await vercelRequest("/v9/projects?teamId=" + encodeURIComponent(TEAM_ID) + "&limit=100");
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return res.status(response.status || 502).json({ success: false, message: data.error?.message || "Could not retrieve Vercel projects." });
    const projects = await Promise.all((data.projects || []).map(async project => {
      let domains = [];
      try {
        const domainResponse = await vercelRequest("/v9/projects/" + encodeURIComponent(project.id) + "/domains?teamId=" + encodeURIComponent(TEAM_ID));
        const domainData = await domainResponse.json().catch(() => ({}));
        if (domainResponse.ok) domains = (domainData.domains || []).map(item => item.name).filter(Boolean);
      } catch (_) {}
      return {
        id: project.id,
        name: project.name,
        repo: project.link?.repo || project.link?.gitRepository?.repo || "",
        domains,
        dashboardUrl: "https://vercel.com/" + encodeURIComponent("abhi-0ae0") + "/" + encodeURIComponent(project.name)
      };
    }));
    return res.status(200).json({ success: true, projects });
  } catch (_) {
    return res.status(500).json({ success: false, message: "Internal server error while loading Vercel projects." });
  }
}
