
import { createClient } from "@supabase/supabase-js";

const ADMIN_EMAIL = "abhishekguptage@gmail.com";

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

  if (
    error ||
    !data.user ||
    data.user.email?.toLowerCase() !== ADMIN_EMAIL
  ) {
    res.status(403).json({ success: false, message: "Admin access denied" });
    return false;
  }

  return true;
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
  if (!["GET", "POST"].includes(req.method)) {
    return res.status(405).json({
      success: false,
      message: "Method not allowed"
    });
  }

  try {
    if (!(await verifyAdmin(req, res))) return;

    if (req.method === "GET") {
      const response = await githubRequest(
        "https://api.github.com/user/repos?sort=updated&per_page=100"
      );

      const data = await response.json();

      if (!response.ok) {
        return res.status(response.status).json({
          success: false,
          message: "Could not load repositories"
        });
      }

      return res.status(200).json({
        success: true,
        repositories: data.map(repo => ({
          name: repo.name,
          full_name: repo.full_name,
          private: repo.private,
          html_url: repo.html_url,
          description: repo.description,
          default_branch: repo.default_branch
        }))
      });
    }

    const name = String(req.body?.name || "").trim();
    const description = String(req.body?.description || "").trim();
    const isPrivate = req.body?.private === true;

    if (!/^[A-Za-z0-9._-]{1,100}$/.test(name)) {
      return res.status(400).json({
        success: false,
        message: "Invalid repository name"
      });
    }

    const response = await githubRequest(
      "https://api.github.com/user/repos",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          description,
          private: isPrivate,
          auto_init: true
        })
      }
    );

    const result = await response.json();

    if (!response.ok) {
      return res.status(response.status).json({
        success: false,
        message: result.message || "Repository creation failed",
        requiredPermissions: response.headers.get("X-Accepted-GitHub-Permissions") || "Not provided by GitHub"
      });
    }

    return res.status(201).json({
      success: true,
      message: "Repository created successfully",
      repository: {
        name: result.name,
        full_name: result.full_name,
        html_url: result.html_url,
        private: result.private
      }
    });

  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal server error"
    });
  }
}
