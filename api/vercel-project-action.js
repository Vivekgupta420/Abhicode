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

async function vercelRequest(path, method = "GET", body) {
  return fetch("https://api.vercel.com" + path, {
    method,
    headers: { Authorization: `Bearer ${process.env.VERCEL_TOKEN}`, "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ success: false, message: "Method not allowed" });
  try {
    if (!(await verifyAdmin(req, res))) return;
    if (!process.env.VERCEL_TOKEN) return res.status(503).json({ success: false, message: "Vercel token is not configured on the server." });
    const { action, projectId } = req.body || {};
    if (!projectId || typeof projectId !== "string" || !projectId.startsWith("prj_")) {
      return res.status(400).json({ success: false, message: "Invalid project ID." });
    }

    const projectResponse = await vercelRequest("/v9/projects/" + encodeURIComponent(projectId) + "?teamId=" + encodeURIComponent(TEAM_ID));
    const project = await projectResponse.json().catch(() => ({}));
    if (!projectResponse.ok) return res.status(projectResponse.status || 502).json({ success: false, message: project.error?.message || "Project not found." });

    if (action === "delete") {
      const deleted = await vercelRequest("/v9/projects/" + encodeURIComponent(projectId) + "?teamId=" + encodeURIComponent(TEAM_ID), "DELETE");
      const data = await deleted.json().catch(() => ({}));
      if (!deleted.ok) return res.status(deleted.status || 502).json({ success: false, message: data.error?.message || "Could not delete project." });
      return res.status(200).json({ success: true, message: "Vercel project deleted." });
    }

    if (action === "redeploy") {
      const latestResponse = await vercelRequest("/v6/deployments?projectId=" + encodeURIComponent(projectId) + "&target=production&limit=1&teamId=" + encodeURIComponent(TEAM_ID));
      const latest = await latestResponse.json().catch(() => ({}));
      const deployment = latest.deployments?.[0];
      if (!latestResponse.ok || !deployment?.uid) return res.status(404).json({ success: false, message: "No production deployment found to redeploy." });
      const redeployed = await vercelRequest("/v13/deployments?teamId=" + encodeURIComponent(TEAM_ID), "POST", { deploymentId: deployment.uid, target: "production" });
      const data = await redeployed.json().catch(() => ({}));
      if (!redeployed.ok) return res.status(redeployed.status || 502).json({ success: false, message: data.error?.message || "Could not start redeployment." });
      return res.status(200).json({ success: true, message: "Redeployment started.", url: data.url || "" });
    }

    return res.status(400).json({ success: false, message: "Unsupported action." });
  } catch (_) {
    return res.status(500).json({ success: false, message: "Internal server error while managing Vercel project." });
  }
}
