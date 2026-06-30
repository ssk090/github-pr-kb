import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
    CallToolRequestSchema,
    ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { queryKnowledgeBase } from "./tools/knowledgeBase";
import { runAgentReview } from "./agent";
import { Octokit } from "@octokit/rest";
import dotenv from "dotenv";

dotenv.config();

// Initialize Octokit
// Note: User needs to provide GITHUB_TOKEN in .env for this to work
const octokit = new Octokit({
    auth: process.env.GITHUB_TOKEN,
});

// Create server instance
const server = new Server(
    {
        name: "pr-knowledge-base-mcp",
        version: "1.0.0",
    },
    {
        capabilities: {
            tools: {},
        },
    }
);

// List available tools
server.setRequestHandler(ListToolsRequestSchema, async () => {
    return {
        tools: [
            {
                name: "query_knowledge_base",
                description: "Search the knowledge base for similar code patterns and past review comments.",
                inputSchema: {
                    type: "object",
                    properties: {
                        query: {
                            type: "string",
                            description: "The search query (code pattern or context).",
                        },
                    },
                    required: ["query"],
                },
            },
            {
                name: "review_diff",
                description: "Review a code diff using the AI agent and knowledge base.",
                inputSchema: {
                    type: "object",
                    properties: {
                        diff: {
                            type: "string",
                            description: "The code diff to review.",
                        },
                        context: {
                            type: "string",
                            description: "Context about the PR or file (e.g., file path, PR title).",
                        },
                    },
                    required: ["diff"],
                },
            },
            {
                name: "post_comment",
                description: "Post a comment to a GitHub Pull Request.",
                inputSchema: {
                    type: "object",
                    properties: {
                        owner: { type: "string" },
                        repo: { type: "string" },
                        pull_number: { type: "number" },
                        body: { type: "string" },
                        commit_id: { type: "string", description: "SHA of the commit to comment on (optional but recommended for review comments)" },
                        path: { type: "string", description: "File path (required for review comments)" },
                        line: { type: "number", description: "Line number (required for review comments)" }
                    },
                    required: ["owner", "repo", "pull_number", "body"],
                },
            },
        ],
    };
});

// Handle tool execution
server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;

    try {
        if (name === "query_knowledge_base") {
            const query = (args as any).query;
            if (!query) throw new Error("Missing query argument");

            const result = await queryKnowledgeBase(query);
            return {
                content: [{ type: "text", text: result }],
            };
        }

        if (name === "review_diff") {
            const diff = (args as any).diff;
            const context = (args as any).context || "No context provided";

            if (!diff) throw new Error("Missing diff argument");

            const result = await runAgentReview(diff, context);
            return {
                content: [{ type: "text", text: result || "No comments." }],
            };
        }

        if (name === "post_comment") {
            const { owner, repo, pull_number, body, commit_id, path, line } = args as any;

            if (path && line) {
                // Review Comment
                await octokit.pulls.createReviewComment({
                    owner,
                    repo,
                    pull_number,
                    body,
                    path,
                    line,
                    commit_id,
                    side: "RIGHT"
                });
            } else {
                // Issue Comment
                await octokit.issues.createComment({
                    owner,
                    repo,
                    issue_number: pull_number,
                    body,
                });
            }

            return {
                content: [{ type: "text", text: "Comment posted successfully." }],
            };
        }

        throw new Error(`Unknown tool: ${name}`);
    } catch (error: any) {
        return {
            content: [{ type: "text", text: `Error: ${error.message}` }],
            isError: true,
        };
    }
});

// Start server
async function main() {
    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error("MCP Server running on stdio");
}

main().catch((error) => {
    console.error("Server error:", error);
    process.exit(1);
});
