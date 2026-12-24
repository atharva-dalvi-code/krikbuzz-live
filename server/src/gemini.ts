// Asks Gemini for JSON and falls back to Groq if Gemini fails.
// Returns the parsed reply, or 'blocked' if Gemini refuses to read the input.
export async function gemini(system: string, text: string, schema: object, timeoutMs: number): Promise<any> {
  if (!process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY is not set');
  try {
    return await askGemini(system, text, schema, timeoutMs);
  } catch (err) {
    if (!process.env.GROQ_API_KEY) throw err;
    console.error('Gemini failed, using Groq:', (err as Error).message);
    return askGroq(system, text, schema as { type?: string }, timeoutMs);
  }
}

async function post(url: string, headers: Record<string, string>, body: object, timeoutMs: number): Promise<any> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${new URL(url).hostname} returned ${res.status}`);
  return res.json();
}

async function askGemini(system: string, text: string, schema: object, timeoutMs: number) {
  const model = process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite';
  const data = await post(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    { 'x-goog-api-key': process.env.GEMINI_API_KEY! },
    {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text }] }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: schema },
    },
    timeoutMs,
  );
  if (data.promptFeedback?.blockReason) return 'blocked';
  return JSON.parse(data.candidates[0].content.parts[0].text);
}

let lastCommentary = 0;

// Converts the Gemini-style schema into the strict JSON Schema that Groq expects.
function strict(s: any): any {
  const type = s.type.toLowerCase();
  if (type === 'array') return { type, items: strict(s.items) };
  if (type !== 'object') return { type, ...(s.enum && { enum: s.enum }) };
  const properties = Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, strict(v)]));
  return { type, properties, required: Object.keys(properties), additionalProperties: false };
}

async function askGroq(system: string, text: string, schema: { type?: string }, timeoutMs: number) {
  // Commentary (the only list reply) is limited, to leave quota for chat moderation and questions.
  if (schema.type === 'ARRAY') {
    if (Date.now() - lastCommentary < 120_000) throw new Error('Groq commentary is resting');
    lastCommentary = Date.now();
  }
  const model = process.env.GROQ_MODEL ?? 'openai/gpt-oss-20b';
  const data = await post(
    'https://api.groq.com/openai/v1/chat/completions',
    { authorization: `Bearer ${process.env.GROQ_API_KEY}` },
    {
      model,
      messages: [
      //   { role: 'system', content: `${system}\nReply with JSON only, shaped {"result": value}, where value matches this schema: ${JSON.stringify(schema)}` },
      //   { role: 'user', content: text },
      // ],
      // response_format: { type: 'json_object' },
              { role: 'system', content: `${system}\nPut your answer in "result". For an unused text field use "", and for an unused number use 0.` },
        { role: 'user', content: text },
      ],
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'reply',
          strict: true,
          schema: strict({ type: 'OBJECT', properties: { result: schema } }),
        },
      },
      ...(model.includes('gpt-oss') && { reasoning_effort: 'low' }),
    },
    timeoutMs,
  );
  const { result } = JSON.parse(data.choices[0].message.content);
  if (result === undefined) throw new Error('Groq reply had no result');
  return result;
}
