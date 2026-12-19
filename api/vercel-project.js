import { createClient } from "@supabase/supabase-js";

const ADMIN_EMAIL = "abhishekguptage@gmail.com";
const GITHUB_OWNER = "Vivekgupta420";
const TEAM_ID = "team_MxjpoBUwXpCeoPUqf01Y7LXs";
const BASE_DOMAIN = "abhicode.cv";

async function verifyAdmin(req, res) {
  const auth = req.headers.authorization || "";
  const jwt = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!jwt) {
    res.status(401).json({ success: false, message: "Login required" });
    return false;
  }
  const supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_PUBLISHABLE_KEY
  );
  const { data, error } = await supabase.auth.getUser(jwt);
  if (error || !data.user || data.user.email?.toLowerCase() !== ADMIN_EMAIL) {
    res.status(403).json({ success: false, message: "Admin access denied" });
    return false;
  }
  return true;
}

async function vercelRequest(path, options = {}) {
  return fetch("https://api.vercel.com" + path, {
    ...options,
    headers: {
      Authorization: `Bearer ${process.env.VERCEL_TOKEN}`,
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ success: false, message: "Method not allowed" });
  }

  try {
    if (!(await verifyAdmin(req, res))) return;
    if (!process.env.VERCEL_TOKEN) {
      return res.status(503).json({
        success: false,
        code: "VERCEL_TOKEN_MISSING",
        message: "Vercel token is not configured on the server yet. Add VERCEL_TOKEN in Vercel Environment Variables."
      });
    }

    const repo = String(req.body?.repo || "").trim();
    const projectName = repo.toLowerCase();
    const description = String(req.body?.description || "").trim().slice(0, 200);
    if (!/^[a-z0-9][a-z0-9._-]{0,99}$/.test(repo)) {
      return res.status(400).json({ success: false, message: "Invalid repository name for Vercel project." });
    }

    const domain = projectName + "." + BASE_DOMAIN;
    let projectResponse = await vercelRequest(
      "/v11/projects?teamId=" + encodeURIComponent(TEAM_ID),
      {
        method: "POST",
        body: JSON.stringify({
          name: projectName,
          framework: "other",
          gitRepository: { type: "github", repo: GITHUB_OWNER + "/" + repo }
        })
      }
    );

    let project = await projectResponse.json().catch(() => ({}));
    if (!projectResponse.ok && (projectResponse.status === 409 || project.error?.code === "project_already_exists")) {
      projectResponse = await vercelRequest(
        "/v9/projects/" + encodeURIComponent(projectName) + "?teamId=" + encodeURIComponent(TEAM_ID)
      );
      project = await projectResponse.json().catch(() => ({}));
    }
    if (!projectResponse.ok || !project.id) {
      return res.status(projectResponse.status || 502).json({
        success: false,
        stage: "project",
        message: project.error?.message || project.message || "Could not create or retrieve Vercel project. Check Vercel GitHub integration and token permissions."
      });
    }

    let domainResponse = await vercelRequest(
      "/v10/projects/" + encodeURIComponent(projectName) + "/domains?teamId=" + encodeURIComponent(TEAM_ID),
      { method: "POST", body: JSON.stringify({ name: domain }) }
    );
    let domainResult = await domainResponse.json().catch(() => ({}));
    if (!domainResponse.ok && (domainResponse.status === 409 || domainResult.error?.code === "domain_already_in_use" || /already exists/i.test(domainResult.error?.message || ""))) {
      domainResponse = await vercelRequest(
        "/v9/projects/" + encodeURIComponent(projectName) + "/domains/" + encodeURIComponent(domain) + "?teamId=" + encodeURIComponent(TEAM_ID)
      );
      domainResult = await domainResponse.json().catch(() => ({}));
    }

    if (!domainResponse.ok) {
      return res.status(domainResponse.status || 502).json({
        success: false,
        stage: "domain",
        projectId: project.id,
        projectName: project.name || projectName,
        message: domainResult.error?.message || domainResult.message || "Vercel project exists, but custom domain could not be attached."
      });
    }

    return res.status(200).json({
      success: true,
      projectId: project.id,
      projectName: project.name || projectName,
      domain,
      url: "https://" + domain,
      verified: domainResult.verified === true,
      message: "Vercel project is connected and the custom domain is assigned. Deployment may take a few minutes."
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Internal server error while configuring Vercel." });
  }
}
