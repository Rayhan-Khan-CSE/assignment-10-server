
import express from "express";
import connectDB from "../config/db.js";

const router = express.Router();

router.post("/chat", async (req, res) => {
  try {
    const { message, history = [] } = req.body;

    if (!message?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Please enter your question.",
      });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        success: false,
        message: "AI assistant is not configured yet.",
      });
    }

    const db = await connectDB();

    const packages = await db
      .collection("cateringPackages")
      .find(
        {
          isAvailable: { $ne: false },
          status: { $nin: ["Inactive", "Hidden"] },
        },
        {
          projection: {
            packageName: 1,
            description: 1,
            category: 1,
            pricePerPerson: 1,
            minGuestCount: 1,
            menuItems: 1,
            additionalInfo: 1,
          },
        }
      )
      .limit(100)
      .toArray();

    const safeHistory = Array.isArray(history)
      ? history.slice(-8).map((x) => ({
        role: x.role === "model" ? "model" : "user",
        parts: [
          {
            text: String(x.text || "").slice(0, 1500),
          },
        ],
      }))
      : [];

    const prompt = `
You are CaterPro Assistant.
Help users choose catering packages.

Recommend ONLY packages in this JSON data.
Never invent price, package, or availability.
Prices are BDT per person.

If no package fits, say so clearly.

Explain booking:
Customer requests, manager accepts/rejects,
service status moves Confirmed > Preparation >
In Progress > Completed, then full payment is available.

No advance/partial payment or negotiation.

Package data:
${JSON.stringify(packages)}

User question:
${message}
`;

    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": process.env.GEMINI_API_KEY,
        },
        body: JSON.stringify({
          contents: [
            ...safeHistory,
            {
              role: "user",
              parts: [{ text: prompt }],
            },
          ],
        }),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.error?.message || "Gemini request failed"
      );
    }

    const answer =
      data.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || "")
        .join("") ||
      "Sorry, I could not prepare an answer.";

    return res.json({
      success: true,
      answer,
    });
  } catch (e) {
    console.error("AI error:", e);

    return res.status(502).json({
      success: false,
      message:
        "AI assistant is temporarily unavailable. Please try again.",
    });
  }
});

export default router;
