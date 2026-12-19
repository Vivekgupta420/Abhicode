import { createClient } from "@supabase/supabase-js";

const ADMIN_EMAIL = "abhishekguptage@gmail.com";
const GITHUB_OWNER = "Vivekgupta420";

async function verifyAdmin(req, res) {
  const auth = req.headers.authorization || "";
  const jwt = auth.startsWith("Bearer ") ? auth.slice(7) : "";

  if (!jwt || !process.env.GITHUB_TOKEN) {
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

function validTarget(repo, path) {
  return /^[A-Za-z0-9._-]{1,100}$/.test(repo || "") &&
    (!path || (!path.startsWith("/") && !path.split("/").some(part => part === ".." || part === ".")));
}

async function githubRequest(url, options = {}) {
  return fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(options.headers || {})
    }
  });
}

export default async function handler(req, res) {
  if (!["GET", "PUT"].includes(req.method)) {
    return res.status(405).json({ success: false, message: "Method not allowed" });
  }

  try {
    if (!(await verifyAdmin(req, res))) return;

    if (req.method === "GET") {
      const repo = String(req.query.repo || "");
      const path = String(req.query.path || "");
      if (!validTarget(repo, path)) {
        return res.status(400).json({ success: false, message: "Invalid repository or path" });
      }

      const suffix = path ? "/" + path.split("/").map(encodeURIComponent).join("/") : "";
      const response = await githubRequest(
        `https://api.github.com/repos/${GITHUB_OWNER}/${encodeURIComponent(repo)}/contents${suffix}`
      );
      const result = await response.json();

      if (!response.ok) {
        return res.status(response.status).json({
          success: false,
          message: result.message || "Could not load repository contents"
        });
      }

      if (Array.isArray(result)) {
        return res.status(200).json({
          success: true,
          type: "directory",
          items: result.map(item => ({
            name: item.name,
            path: item.path,
            type: item.type,
            size: item.size,
            sha: item.sha
          }))
        });
      }

      if (result.type !== "file" || result.encoding !== "base64") {
        return res.status(400).json({ success: false, message: "This file format cannot be edited here." });
      }

      return res.status(200).json({
        success: true,
        type: "file",
        name: result.name,
        path: result.path,
        sha: result.sha,
        content: Buffer.from(result.content.replace(/\n/g, ""), "base64").toString("utf8")
      });
    }

    const repo = String(req.body?.repo || "");
    const path = String(req.body?.path || "");
    const content = String(req.body?.content ?? "");
    const sha = String(req.body?.sha || "");
    const message = String(req.body?.message || "Update file from AbhiCode Admin").slice(0, 120);

    if (!validTarget(repo, path) || !path || path.endsWith("/")) {
      return res.status(400).json({ success: false, message: "Invalid repository file path" });
    }

    const payload = {
      message,
      content: Buffer.from(content, "utf8").toString("base64")
    };
    if (sha) payload.sha = sha;

    const response = await githubRequest(
      `https://api.github.com/repos/${GITHUB_OWNER}/${encodeURIComponent(repo)}/contents/${path.split("/").map(encodeURIComponent).join("/")}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      }
    );
    const result = await response.json();

    if (!response.ok) {
      return res.status(response.status).json({
        success: false,
        message: result.message || "Could not save file"
      });
    }

    return res.status(200).json({
      success: true,
      message: "File saved to GitHub",
      sha: result.content?.sha,
      commit: result.commit?.html_url
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
}
