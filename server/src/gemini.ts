import { z } from 'zod';
import { config } from './config.js';

const boundingBoxSchema = z.tuple([
  z.number().min(0).max(1000),
  z.number().min(0).max(1000),
  z.number().min(0).max(1000),
  z.number().min(0).max(1000),
]);

const visionSchema = z.object({
  boundingBox: boundingBoxSchema,
  label: z.string().min(1),
  qualityScore: z.number().min(0).max(1),
  visualSignature: z.string().min(16),
});

type GeminiPart = { inlineData?: { data: string; mimeType: string }; text?: string };

async function geminiRequest<T>(path: string, body: unknown) {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/${path}?key=${config.GEMINI_API_KEY}`,
    {
      body: JSON.stringify(body),
      headers: {
        'Content-Type': 'application/json',
      },
      method: 'POST',
    },
  );

  const payload = (await response.json()) as T & { error?: { message?: string } };
  if (!response.ok) {
    throw new Error(payload.error?.message ?? `Gemini request failed with ${response.status}.`);
  }

  return payload;
}

export async function analyzeProductImage(image: Buffer, mimeType: string) {
  const parts: GeminiPart[] = [
    {
      text:
        'Object detection task. Find only the single grocery product that the shopkeeper intends to scan. ' +
        'Choose the product closest to the image center when several products are visible. ' +
        'Return a tight bounding box around that product only using normalized [ymin, xmin, ymax, xmax] coordinates from 0 to 1000. ' +
        'The box must hug the visible product boundary: exclude table, shelf, hand, background, other products, and empty margin. ' +
        'Do not return the whole photo unless the product really fills the whole photo. ' +
        'Write visualSignature as one short Vietnamese or English packaging signature focused on brand text, product name text, flavor, size, dominant colors, packaging format, logo marks, and visible distinguishing details. ' +
        'Do not identify people, shelves, hands, or background objects as the product. Estimate qualityScore from 0 to 1 for recognition usefulness.',
    },
    {
      inlineData: {
        data: image.toString('base64'),
        mimeType,
      },
    },
  ];

  const payload = await geminiRequest<{
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  }>(`models/${config.GEMINI_VISION_MODEL}:generateContent`, {
    contents: [{ parts }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: {
        properties: {
          boundingBox: {
            description: 'Normalized [ymin, xmin, ymax, xmax] product box from 0 to 1000.',
            items: { type: 'NUMBER' },
            maxItems: 4,
            minItems: 4,
            type: 'ARRAY',
          },
          label: { type: 'STRING' },
          qualityScore: { type: 'NUMBER' },
          visualSignature: { type: 'STRING' },
        },
        required: ['boundingBox', 'label', 'qualityScore', 'visualSignature'],
        type: 'OBJECT',
      },
      thinkingConfig: {
        thinkingBudget: 0,
      },
      maxOutputTokens: 480,
      temperature: 0.1,
    },
  });

  const text = payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('');
  if (!text) {
    throw new Error('Gemini returned no product analysis.');
  }

  return visionSchema.parse(JSON.parse(text));
}

export async function embedSignature(signature: string) {
  const payload = await geminiRequest<{ embedding?: { values?: number[] } }>(
    `models/${config.GEMINI_EMBEDDING_MODEL}:embedContent`,
    {
      content: {
        parts: [{ text: signature }],
      },
      outputDimensionality: config.GEMINI_EMBEDDING_DIMENSIONS,
      taskType: 'RETRIEVAL_QUERY',
    },
  );
  const embedding = payload.embedding?.values;
  if (!embedding?.length) {
    throw new Error('Gemini returned no embedding.');
  }

  return embedding;
}

export async function embedReferenceSignature(signature: string) {
  const payload = await geminiRequest<{ embedding?: { values?: number[] } }>(
    `models/${config.GEMINI_EMBEDDING_MODEL}:embedContent`,
    {
      content: {
        parts: [{ text: signature }],
      },
      outputDimensionality: config.GEMINI_EMBEDDING_DIMENSIONS,
      taskType: 'RETRIEVAL_DOCUMENT',
    },
  );
  const embedding = payload.embedding?.values;
  if (!embedding?.length) {
    throw new Error('Gemini returned no reference embedding.');
  }

  return embedding;
}
