
export default function handler(req, res) {
  res.status(200).json({
    success: true,
    message: "AbhiCode Backend is running!",
    platform: "AbhiCode"
  });
}
