import { openai } from "./utils/clients";
import { queryKnowledgeBase } from "./tools/knowledgeBase";
import { ChatCompletionTool } from "openai/resources/chat/completions";

const tools: ChatCompletionTool[] = [
    {
        type: "function",
        function: {
            name: "query_knowledge_base",
            description: "Search the knowledge base for similar code patterns and past review comments. Use this to find out how the expert reviewer handled similar situations.",
            parameters: {
                type: "object",
                properties: {
                    query: {
                        type: "string",
                        description: "The search query. Should include the code pattern and the context.",
                    },
                },
                required: ["query"],
            },
        },
    },
];

export async function runAgentReview(codeDiff: string, prContext: string) {
    const systemPrompt = `You are an expert code reviewer bot. 
Your goal is to review new code based on the historical comments of a specific expert engineer.
You have access to a knowledge base of their past reviews.

Process:
1. Analyze the new code diff.
2. Search the knowledge base for similar code or issues using 'query_knowledge_base'.
3. If you find relevant past comments that apply to this new code, generate a review comment pointing out the issue and suggesting the fix, citing the past precedent.
4. If the new code looks correct or doesn't match any past patterns, YOU MUST PERFORM A GENERAL REVIEW.
   - Check for bugs, security issues, performance problems, and code quality.
   - If you find a significant issue, report it.
   - If the code is fine, return "NO_COMMENT".

Do not comment on trivial things (formatting, etc.) unless the expert has done so in the past.
Be concise and helpful.`;

    const messages: any[] = [
        { role: "system", content: systemPrompt },
        { role: "user", content: `PR Context: ${prContext}\n\nCode Diff:\n${codeDiff}` },
    ];

    // First call to LLM
    let response = await openai.chat.completions.create({
        model: process.env.LLM_MODEL || "gpt-4o",
        messages: messages,
        tools: tools,
        tool_choice: "auto",
    });

    let message = response.choices[0].message;

    // Handle Tool Calls
    if (message.tool_calls) {
        messages.push(message); // Add the assistant's message with tool calls

        for (const toolCall of message.tool_calls) {
            if (toolCall.function.name === "query_knowledge_base") {
                const args = JSON.parse(toolCall.function.arguments);
                console.log(`Agent querying KB: ${args.query}`);

                const toolResult = await queryKnowledgeBase(args.query);

                messages.push({
                    tool_call_id: toolCall.id,
                    role: "tool",
                    name: "query_knowledge_base",
                    content: toolResult,
                });
            }
        }

        // Second call to LLM with tool results
        response = await openai.chat.completions.create({
            model: process.env.LLM_MODEL || "gpt-4o",
            messages: messages,
        });

        message = response.choices[0].message;
    }

    return message.content;
}
