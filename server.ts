import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

type ProviderId = "gemini" | "groq" | "openrouter";

const PROVIDER_CATALOG: Record<
  ProviderId,
  {
    label: string;
    envVar: string;
    models: { id: string; label: string }[];
  }
> = {
  gemini: {
    label: "Google Gemini",
    envVar: "GEMINI_API_KEY",
    models: [
      { id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen (Fast)" },
      { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash Lite" },
    ],
  },
  groq: {
    label: "Groq Cloud",
    envVar: "GROQ_API_KEY",
    models: [
      { id: "llama-3.3-70b-versatile", label: "Llama 3.3 70B Versatile" },
      { id: "llama-3.1-8b-instant", label: "Llama 3.1 8B Instant" },
    ],
  },
  openrouter: {
    label: "OpenRouter",
    envVar: "OPENROUTER_API_KEY",
    models: [
      { id: "google/gemini-2.5-flash", label: "Gemini 2.5 Flash (OR)" },
      { id: "openai/gpt-4o-mini", label: "GPT-4o Mini (OR)" },
      { id: "anthropic/claude-3.5-sonnet", label: "Claude 3.5 Sonnet (OR)" },
    ],
  },
};

const NcgSummarySchema = z.object({
  entities: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
      }).passthrough()
    )
    .default([]),
  actions: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        method: z.string().optional(),
        targetEntity: z.string().optional(),
        endpoint: z
          .object({
            path: z.string(),
            method: z.string(),
            parameters: z.array(z.any()).default([]),
          })
          .optional(),
      }).passthrough()
    )
    .default([]),
}).passthrough();

const CompilerRequestSchema = z.object({
  goal: z.string().trim().min(1, "Operational goal is required").max(4000),
  ncg: NcgSummarySchema,
  provider: z.enum(["gemini", "groq", "openrouter"]).default("gemini"),
  model: z.string().trim().optional(),
});

const EnrichRequestSchema = z.object({
  ncg: NcgSummarySchema,
  ir: z.object({
    nodes: z.array(
      z.object({
        id: z.string(),
        type: z.string(),
        config: z.record(z.string(), z.any()).optional(),
      }).passthrough()
    ),
    metadata: z.object({
      originalGoal: z.string(),
    }).passthrough(),
  }),
  provider: z.enum(["gemini", "groq", "openrouter"]).default("gemini"),
  model: z.string().trim().optional(),
});

const RefinementOutputSchema = z.object({
  clarifyingQuestions: z.array(z.string()),
  ambiguities: z.array(z.string()),
  suggestedGoal: z.string(),
});

const IntentOutputSchema = z.object({
  goal: z.string(),
  entities: z.array(z.string()),
  actions: z.array(z.string()),
  constraints: z.array(z.string()),
  parameters: z
    .array(
      z.object({
        actionId: z.string(),
        paramName: z.string(),
        in: z.enum(["path", "query", "header", "body"]).catch("query"),
        suggestedValue: z.string(),
        description: z.string(),
      })
    )
    .default([]),
});

const EnrichOutputSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      description: z.string(),
      tooltip: z.string(),
    })
  ),
});

function cleanJsonText(raw: string): string {
  const stripped = raw.replace(/```json/gi, "").replace(/```/g, "").trim();
  const firstBrace = stripped.indexOf("{");
  const lastBrace = stripped.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    return stripped.slice(firstBrace, lastBrace + 1);
  }
  return stripped;
}

function resolveProviderAndModel(provider: ProviderId, requestedModel?: string) {
  const catalog = PROVIDER_CATALOG[provider];
  const allowedIds = catalog.models.map((m) => m.id);
  const model =
    requestedModel && allowedIds.includes(requestedModel)
      ? requestedModel
      : catalog.models[0].id;
  return { provider, model, envVar: catalog.envVar };
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err: any = new Error(
      "GEMINI_API_KEY is not configured in Settings > Secrets."
    );
    err.status = 503;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

async function callOpenAICompatibleProvider(
  provider: "groq" | "openrouter",
  model: string,
  systemPrompt: string,
  userPrompt: string
): Promise<string> {
  const isGroq = provider === "groq";
  const apiKey = isGroq
    ? process.env.GROQ_API_KEY
    : process.env.OPENROUTER_API_KEY;
  const envVar = isGroq ? "GROQ_API_KEY" : "OPENROUTER_API_KEY";

  if (!apiKey) {
    const err: any = new Error(
      `${envVar} is not configured on the server. Add it in Settings > Secrets or switch to Google Gemini.`
    );
    err.status = 503;
    throw err;
  }

  const endpoint = isGroq
    ? "https://api.groq.com/openai/v1/chat/completions"
    : "https://openrouter.ai/api/v1/chat/completions";

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
  };
  if (!isGroq) {
    headers["HTTP-Referer"] = process.env.APP_URL || "http://localhost:3000";
    headers["X-Title"] = "API TaskApp Compiler Studio";
  }

  const res = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model,
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    }),
  });

  if (!res.ok) {
    const bodyText = await res.text().catch(() => "");
    const err: any = new Error(
      `${provider.toUpperCase()} API error (${res.status}): ${bodyText.slice(0, 200) || res.statusText}`
    );
    err.status = res.status === 429 ? 429 : 502;
    throw err;
  }

  const data: any = await res.json();
  return data?.choices?.[0]?.message?.content || "";
}

function buildNcgSummary(ncg: z.infer<typeof NcgSummarySchema>) {
  return ncg.entities.map((e) => ({
    id: e.id,
    name: e.name,
    actions: ncg.actions
      .filter((a) => a.targetEntity === e.id || !a.targetEntity)
      .map((a) => ({
        id: a.id,
        name: a.name,
        method: a.method,
        path: a.endpoint?.path,
        parameters: a.endpoint?.parameters || [],
      })),
  }));
}

function handleApiError(res: express.Response, error: any, context: string) {
  console.error(`${context} error:`, error?.message || error);
  const msg = String(error?.message || "Unexpected compiler server error");
  if (
    error?.status === 429 ||
    msg.includes("429") ||
    msg.includes("quota") ||
    msg.includes("RESOURCE_EXHAUSTED")
  ) {
    return res.status(429).json({
      error:
        "AI provider rate limit or quota reached. Please retry shortly or switch to Gemini 3.5 Flash Lite.",
    });
  }
  const status = typeof error?.status === "number" ? error.status : 500;
  return res.status(status).json({ error: msg });
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: "4mb" }));

  // Provider capability discovery (never exposes secret values)
  app.get("/api/providers", (_req, res) => {
    const providers = (Object.keys(PROVIDER_CATALOG) as ProviderId[]).map(
      (id) => {
        const entry = PROVIDER_CATALOG[id];
        return {
          id,
          label: entry.label,
          configured: Boolean(process.env[entry.envVar]),
          envVar: entry.envVar,
          models: entry.models,
        };
      }
    );
    res.json({ providers });
  });

  // Goal Refinement API
  app.post("/api/compiler/refine", async (req, res) => {
    try {
      const parsed = CompilerRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues.map((i) => i.message).join("; "),
        });
      }

      const { goal, ncg, provider, model: reqModel } = parsed.data;
      const { model } = resolveProviderAndModel(provider, reqModel);
      const summary = JSON.stringify(buildNcgSummary(ncg));

      const prompt = `You are an expert systems analyst. A user has provided an operational goal for an API-driven workflow.

API Capabilities (NCG): ${summary}

User Goal: ${goal}

Analyze the goal for ambiguities and missing details relative to the API.
Return JSON with keys:
- "clarifyingQuestions": 3-5 short clarifying questions to resolve ambiguities.
- "ambiguities": list of specific ambiguities identified.
- "suggestedGoal": a single, clear, comprehensive goal description referencing concrete entities, filters, and operations from the API.`;

      let rawText = "";
      if (provider === "gemini") {
        const ai = getGeminiClient();
        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            temperature: 0,
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                clarifyingQuestions: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                ambiguities: { type: Type.ARRAY, items: { type: Type.STRING } },
                suggestedGoal: { type: Type.STRING },
              },
              required: [
                "clarifyingQuestions",
                "ambiguities",
                "suggestedGoal",
              ],
            },
          },
        });
        rawText = response.text || "";
      } else {
        rawText = await callOpenAICompatibleProvider(
          provider,
          model,
          "You output strictly valid JSON matching { clarifyingQuestions: string[], ambiguities: string[], suggestedGoal: string }.",
          prompt
        );
      }

      const json = JSON.parse(cleanJsonText(rawText));
      const validated = RefinementOutputSchema.parse(json);
      res.json(validated);
    } catch (error: any) {
      handleApiError(res, error, "Refinement");
    }
  });

  // Intent Compiler API (strictly bounded, temperature: 0)
  app.post("/api/compiler/intent", async (req, res) => {
    try {
      const parsed = CompilerRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues.map((i) => i.message).join("; "),
        });
      }

      const { goal, ncg, provider, model: reqModel } = parsed.data;
      const { model } = resolveProviderAndModel(provider, reqModel);
      const summary = JSON.stringify(buildNcgSummary(ncg));

      const prompt = `You are a precise, bounded intent compiler. Map the user goal onto the API Capability Graph (NCG).
Goal: ${goal}
NCG Summary: ${summary}

Extract a structured intent graph.
CRITICAL Rules:
1. "entities" MUST ONLY contain entity IDs from the NCG above (if no entity exists, derive the primary resource noun).
2. "actions" MUST ONLY contain action IDs from the NCG above. Do not invent new IDs. Include BOTH read/list actions needed to fetch targets AND mutation actions needed to apply updates.
3. "constraints" MUST list explicit filter predicates (e.g., "firmwareVersion < 100", "platform = tizen", "status = pending").
4. "parameters": For each relevant action parameter in NCG, suggest a concrete "suggestedValue" (use "{{item.id}}" when a path parameter targets items returned by a prior list/filter step) and a concise "description".`;

      let rawText = "";
      if (provider === "gemini") {
        const ai = getGeminiClient();
        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            temperature: 0,
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                goal: { type: Type.STRING },
                entities: { type: Type.ARRAY, items: { type: Type.STRING } },
                actions: { type: Type.ARRAY, items: { type: Type.STRING } },
                constraints: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                parameters: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      actionId: { type: Type.STRING },
                      paramName: { type: Type.STRING },
                      in: { type: Type.STRING },
                      suggestedValue: { type: Type.STRING },
                      description: { type: Type.STRING },
                    },
                    required: [
                      "actionId",
                      "paramName",
                      "in",
                      "suggestedValue",
                      "description",
                    ],
                  },
                },
              },
              required: [
                "goal",
                "entities",
                "actions",
                "constraints",
                "parameters",
              ],
            },
          },
        });
        rawText = response.text || "";
      } else {
        rawText = await callOpenAICompatibleProvider(
          provider,
          model,
          "You output strictly valid JSON matching { goal, entities: string[], actions: string[], constraints: string[], parameters: { actionId, paramName, in, suggestedValue, description }[] }.",
          prompt
        );
      }

      const json = JSON.parse(cleanJsonText(rawText));
      const validated = IntentOutputSchema.parse(json);
      res.json(validated);
    } catch (error: any) {
      handleApiError(res, error, "Intent compilation");
    }
  });

  // Optional UI Enrichment API (generates human-readable labels, descriptions, tooltips for IR nodes)
  app.post("/api/compiler/enrich", async (req, res) => {
    try {
      const parsed = EnrichRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues.map((i) => i.message).join("; "),
        });
      }

      const { ncg, ir, provider, model: reqModel } = parsed.data;
      const { model } = resolveProviderAndModel(provider, reqModel);

      const prompt = `Generate concise, human-friendly UI labels, descriptions, and helpful operator tooltips for each IR execution node.
Original Goal: ${ir.metadata.originalGoal}
IR Nodes: ${JSON.stringify(
        ir.nodes.map((n) => ({
          id: n.id,
          type: n.type,
          config: n.config,
        }))
      )}
Entities: ${JSON.stringify(ncg.entities.map((e) => e.name))}

Return JSON with "items": an array of { "id": "<exact node id>", "label": "<2-5 words>", "description": "<1 clear sentence>", "tooltip": "<concise operator safety/usage tip>" }.`;

      let rawText = "";
      if (provider === "gemini") {
        const ai = getGeminiClient();
        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            temperature: 0,
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                items: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: { type: Type.STRING },
                      label: { type: Type.STRING },
                      description: { type: Type.STRING },
                      tooltip: { type: Type.STRING },
                    },
                    required: ["id", "label", "description", "tooltip"],
                  },
                },
              },
              required: ["items"],
            },
          },
        });
        rawText = response.text || "";
      } else {
        rawText = await callOpenAICompatibleProvider(
          provider,
          model,
          "You output strictly valid JSON matching { items: { id, label, description, tooltip }[] }.",
          prompt
        );
      }

      const json = JSON.parse(cleanJsonText(rawText));
      const validated = EnrichOutputSchema.parse(json);
      const map: Record<string, { label: string; description: string; tooltip: string }> = {};
      validated.items.forEach((item) => {
        map[item.id] = {
          label: item.label,
          description: item.description,
          tooltip: item.tooltip,
        };
      });
      res.json({ enrichment: map });
    } catch (error: any) {
      handleApiError(res, error, "UI enrichment");
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
