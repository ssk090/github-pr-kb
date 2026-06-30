import { Octokit } from "@octokit/rest";
import { openai, qdrant, COLLECTION_NAME } from "../utils/clients";
import dotenv from "dotenv";

dotenv.config();

const OWNER = process.env.TARGET_REPO_OWNER;
const REPO = process.env.TARGET_REPO_NAME;
const EXPERT_USER = process.env.EXPERT_USERNAME;

if (!OWNER || !REPO || !EXPERT_USER) {
    console.error("Missing env vars: TARGET_REPO_OWNER, TARGET_REPO_NAME, EXPERT_USERNAME");
    process.exit(1);
}

// Initialize Octokit (use GITHUB_TOKEN or PAT)
const octokit = new Octokit({
    auth: process.env.GITHUB_TOKEN,
});

export async function runIngestion(lookbackDays?: number) {
    console.log(`Starting ingestion for ${OWNER}/${REPO}, filtering for ${EXPERT_USER}...`);
    if (lookbackDays) {
        console.log(`Incremental mode: Looking back ${lookbackDays} days.`);
    }

    // 1. Ensure Collection Exists
    const collections = await qdrant.getCollections();
    const exists = collections.collections.some((c: any) => c.name === COLLECTION_NAME);

    if (!exists) {
        await qdrant.createCollection(COLLECTION_NAME, {
            vectors: {
                size: 1536, // OpenAI embedding size (text-embedding-3-small)
                distance: "Cosine",
            },
        });
        console.log(`Created collection ${COLLECTION_NAME}`);
    }

    // Helper to sleep
    const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

    let page = 1;
    let hasNextPage = true;
    const cutoffDate = lookbackDays ? new Date(Date.now() - lookbackDays * 24 * 60 * 60 * 1000) : null;

    while (hasNextPage) {
        console.log(`Fetching PRs page ${page}...`);

        const prs = await octokit.pulls.list({
            owner: OWNER!,
            repo: REPO!,
            state: "closed",
            sort: "updated",
            direction: "desc",
            per_page: 100,
            page: page,
        });

        if (prs.data.length === 0) {
            hasNextPage = false;
            break;
        }

        // Check if we passed the cutoff date
        if (cutoffDate) {
            const lastPr = prs.data[prs.data.length - 1];
            const lastPrDate = new Date(lastPr.updated_at);
            if (lastPrDate < cutoffDate) {
                console.log(`Reached cutoff date ${cutoffDate.toISOString()}. Stopping pagination.`);
                hasNextPage = false;
                // Don't break immediately, process the valid PRs in this page
            }
        }

        const mergedPrs = prs.data.filter((pr: any) => {
            if (!pr.merged_at) return false;
            if (cutoffDate && new Date(pr.updated_at) < cutoffDate) return false;
            return true;
        });

        console.log(`  Found ${mergedPrs.length} merged PRs on page ${page} (matching criteria).`);

        for (const pr of mergedPrs) {
            console.log(`Processing PR #${pr.number}: ${pr.title}`);

            // Rate Limit Protection: Sleep 1s between PRs
            await sleep(1000);

            // 3. Fetch Review Comments
            try {
                const comments = await octokit.pulls.listReviewComments({
                    owner: OWNER!,
                    repo: REPO!,
                    pull_number: pr.number,
                });

                // 4. Filter by Expert
                const expertComments = comments.data.filter(
                    (c: any) => c.user?.login === EXPERT_USER
                );

                if (expertComments.length === 0) continue;

                console.log(`  Found ${expertComments.length} comments by ${EXPERT_USER}`);

                for (const comment of expertComments) {
                    if (!comment.diff_hunk) continue;

                    // 5. Generate Summary with AI
                    const context = `
Code Diff:
${comment.diff_hunk}

Review Comment:
${comment.body}
`;

                    try {
                        // Rate Limit Protection: Sleep 500ms between AI calls
                        await sleep(500);

                        const summaryResponse = await openai.chat.completions.create({
                            model: process.env.LLM_MODEL || "gpt-4o",
                            messages: [
                                {
                                    role: "system",
                                    content: "You are a technical assistant. Summarize the code issue and the reviewer's feedback in 1-2 sentences. Focus on the 'why' and the 'fix'.",
                                },
                                {
                                    role: "user",
                                    content: context,
                                },
                            ],
                        });

                        const summary = summaryResponse.choices[0].message.content || "No summary";

                        // 6. Embed and Store
                        const textToEmbed = `Summary: ${summary}\n\nCode:\n${comment.diff_hunk}\n\nComment:\n${comment.body}`;

                        const embeddingResponse = await openai.embeddings.create({
                            model: process.env.EMBEDDING_MODEL || "text-embedding-3-small",
                            input: textToEmbed,
                        });

                        const embedding = embeddingResponse.data[0].embedding;

                        await qdrant.upsert(COLLECTION_NAME, {
                            wait: true,
                            points: [
                                {
                                    id: comment.id, // Qdrant IDs can be numbers or UUIDs
                                    vector: embedding,
                                    payload: {
                                        pr_number: pr.number,
                                        file_path: comment.path,
                                        author: comment.user?.login || "unknown",
                                        created_at: comment.created_at,
                                        summary: summary,
                                        comment_body: comment.body,
                                        diff_hunk: comment.diff_hunk,
                                        content: textToEmbed
                                    },
                                },
                            ],
                        });

                        console.log(`  Stored comment ${comment.id}`);
                    } catch (err) {
                        console.error(`  Error processing comment ${comment.id}:`, err);
                    }
                }
            } catch (err) {
                console.error(`Error fetching comments for PR #${pr.number}:`, err);
            }
        }

        page++;
        // Safety break to prevent infinite loops during testing
        if (page > 50) {
            console.log("Reached safety limit of 50 pages. Stopping.");
            break;
        }
    }
    console.log("Ingestion complete!");
}

if (require.main === module) {
    runIngestion().catch(console.error);
}
