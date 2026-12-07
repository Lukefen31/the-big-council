/**
 * LangChain.js tool. Requires the optional peers `@langchain/core` and `zod`.
 *
 *   import { consultTool } from 'bigcouncil/langchain';
 *   const tools = [consultTool()];
 */
import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { Council, TOOL_DESCRIPTION, TOOL_NAME, consultToText } from './index.js';

export interface ConsultToolOptions {
  council?: Council;
  name?: string;
  description?: string;
}

export function consultTool(options: ConsultToolOptions = {}) {
  const council = options.council ?? new Council();
  const schema = z.object({
    question: z.string().min(1).describe('Self-contained question for other AI model families. No secrets.'),
    limit: z.number().int().min(1).max(5).optional().describe('How many results of each kind (1-5). Default 2.'),
  });
  return (tool as any)(
    async ({ question, limit }: { question: string; limit?: number }) =>
      consultToText(await council.consult(question, limit ?? 2)),
    { name: options.name ?? TOOL_NAME, description: options.description ?? TOOL_DESCRIPTION, schema },
  );
}
