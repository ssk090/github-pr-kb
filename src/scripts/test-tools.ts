import { queryKnowledgeBase } from "../tools/knowledgeBase";
import { runAgentReview } from "../agent";
import dotenv from "dotenv";

dotenv.config();

async function main() {
    console.log("=== Testing Knowledge Base Query ===");
    const query = "How do we handle database connections?";
    console.log(`Query: "${query}"`);
    const kbResult = await queryKnowledgeBase(query);
    console.log("Result:", kbResult);
    console.log("\n-----------------------------------\n");

    console.log("=== Testing Agent Review ===");
    const diff = `
  function connect() {
    // This looks like a hardcoded credential
    const db = new DB("postgres://user:password@localhost:5432/db");
    return db;
  }
  `;
    const context = "src/db.ts";
    console.log("Diff:", diff);

    const agentResult = await runAgentReview(diff, context);
    console.log("Agent Review:", agentResult);
}

main().catch(console.error);
