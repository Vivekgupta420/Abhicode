import { createClient } from "@supabase/supabase-js";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({ success: false });
  }

  try {
    const auth = req.headers.authorization || "";
    const jwt = auth.startsWith("Bearer ") ? auth.slice(7) : "";

    if (!jwt || !process.env.GITHUB_TOKEN) {
      return res.status(401).json({
        success: false,
        message: "Login required"
      });
    }

    const supabase = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_PUBLISHABLE_KEY
    );

    const { data, error } = await supabase.auth.getUser(jwt);

    if (error || !data.user) {
      return res.status(401).json({
        success: false,
        message: "Invalid login"
      });
    }

    if (
      data.user.email?.toLowerCase() !==
      "abhishekguptage@gmail.com"
    ) {
      return res.status(403).json({
        success: false,
        message: "Admin access denied"
      });
    }

    const response = await fetch("https://api.github.com/user", {
      headers: {
        Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28"
      }
    });

    if (!response.ok) {
      return res.status(502).json({
        success: false,
        message: "GitHub connection failed"
      });
    }

    const github = await response.json();

    return res.status(200).json({
      success: true,
      message: "GitHub connected successfully",
      username: github.login
    });

  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal server error"
    });
  }
}