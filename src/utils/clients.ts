import { OpenAI } from "openai";
import { QdrantClient } from "@qdrant/js-client-rest";
import dotenv from "dotenv";

dotenv.config();

if (!process.env.OPENAI_API_KEY && !process.env.USE_OLLAMA) {
    console.warn("Warning: OPENAI_API_KEY is not set and USE_OLLAMA is not enabled");
}

export const openai = new OpenAI({
    apiKey: process.env.USE_OLLAMA === "true" ? "ollama" : process.env.OPENAI_API_KEY,
    baseURL: process.env.USE_OLLAMA === "true" ? (process.env.OLLAMA_BASE_URL || "http://localhost:11434/v1") : undefined,
});

export const qdrant = new QdrantClient({
    url: process.env.QDRANT_URL || "http://localhost:6333",
    apiKey: process.env.QDRANT_API_KEY,
});

export const COLLECTION_NAME = "pr_knowledge_base";
