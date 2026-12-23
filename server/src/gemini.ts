// Returns the model's JSON reply, or 'blocked' if Gemini refuses to read the input.
export async function gemini(system: string, text: string, schema: object, timeoutMs: number): Promise<any> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY is not set');
  const model = process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite';
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text }] }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: schema },
    }),
  });
  if (!res.ok) throw new Error(`Gemini returned ${res.status}`);
  const data: any = await res.json();
  if (data.promptFeedback?.blockReason) return 'blocked';
  return JSON.parse(data.candidates[0].content.parts[0].text);
}
