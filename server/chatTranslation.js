// Keep provider configuration on the server. The browser supplies only the prompt.
export function chatTranslation({ OPENAI_BASE_URL, OPENAI_MODEL, OPENAI_API_KEY }) {
  if (!OPENAI_BASE_URL || !OPENAI_MODEL?.trim()) return null;

  let endpoint;
  try {
    endpoint = new URL(OPENAI_BASE_URL);
  } catch {
    return null;
  }
  if (!["https:", "http:"].includes(endpoint.protocol) || endpoint.username ||
      endpoint.password || endpoint.search || endpoint.hash) return null;
  endpoint.pathname = endpoint.pathname.replace(/\/+$/, "") + "/chat/completions";

  return async (req, res) => {
    const prompt = req.body?.prompt;
    if (typeof prompt !== "string" || !prompt) {
      return res.status(400).json({ error: "A translation prompt is required" });
    }

    const headers = { "Content-Type": "application/json" };
    if (OPENAI_API_KEY) headers.Authorization = `Bearer ${OPENAI_API_KEY}`;
    try {
      const result = await fetch(endpoint, {
        method: "POST",
        headers,
        redirect: "error",
        signal: AbortSignal.timeout(60000),
        body: JSON.stringify({
          model: OPENAI_MODEL,
          messages: [
            {
              role: "system",
              content: 'Return only a JSON object with "translation" (string) and "notable words" (array of objects with "word" and "explanation" strings).',
            },
            { role: "user", content: prompt },
          ],
          response_format: { type: "json_object" },
          stream: false,
        }),
      });
      if (!result.ok) {
        return res.status(result.status === 429 ? 429 : 502)
          .json({ error: "Translation service rejected the request" });
      }
      const data = await result.json();
      const content = data.choices?.[0]?.message?.content;
      const answer = JSON.parse(content);
      const words = answer?.["notable words"];
      if (typeof answer?.translation !== "string" || !Array.isArray(words) ||
          !words.every(w => typeof w?.word === "string" && typeof w.explanation === "string")) {
        return res.status(502).json({ error: "Invalid translation format" });
      }
      // Match the non-streaming /api/generate envelope consumed by the UI.
      return res.json({ response: content });
    } catch {
      return res.status(502).json({ error: "Translation service unavailable or invalid reply" });
    }
  };
}
