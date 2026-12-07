/**
 * Vercel AI SDK tool. Requires the optional peers `ai` and `zod`.
 *
 *   import { consultTool } from 'bigcouncil/ai-sdk';
 *   const result = await generateText({ model, tools: { consult_big_council: consultTool() }, prompt });
 */
import { tool } from 'ai';
import { z } from 'zod';
import { Council, TOOL_DESCRIPTION, consultToText } from './index.js';

export interface ConsultToolOptions {
  council?: Council;
  description?: string;
}

export function consultTool(options: ConsultToolOptions = {}) {
  const council = options.council ?? new Council();
  const parameters = z.object({
    question: z.string().min(1).describe('Self-contained question for other AI model families. No secrets.'),
    limit: z.number().int().min(1).max(5).default(2).describe('How many results of each kind (1-5).'),
  });
  // `inputSchema` is the AI SDK v5+ name, `parameters` the v4 name; passing both keeps either working.
  const def: any = {
    description: options.description ?? TOOL_DESCRIPTION,
    inputSchema: parameters,
    parameters,
    execute: async ({ question, limit }: { question: string; limit?: number }) =>
      consultToText(await council.consult(question, limit ?? 2)),
  };
  return (tool as any)(def);
}
