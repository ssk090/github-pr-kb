import { qdrant, COLLECTION_NAME, openai } from "../utils/clients";

export async function queryKnowledgeBase(query: string, nResults: number = 3) {
    try {
        // Generate embedding for the query
        const embeddingResponse = await openai.embeddings.create({
            model: process.env.EMBEDDING_MODEL || "text-embedding-3-small",
            input: query,
        });

        const embedding = embeddingResponse.data[0].embedding;

        const results = await qdrant.search(COLLECTION_NAME, {
            vector: embedding,
            limit: nResults,
        });

        if (results.length === 0) {
            return "No relevant past comments found.";
        }

        return results.map((res: any, i: number) => {
            const meta = res.payload || {};
            const content = meta.content || "";
            return `--- Result ${i + 1} ---\nMetadata: ${JSON.stringify(meta)}\nContent:\n${content}\n`;
        }).join("\n");

    } catch (error) {
        console.error("Error querying knowledge base:", error);
        return "Error querying knowledge base.";
    }
}
