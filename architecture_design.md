# GitHub PR Knowledge Base & Reviewer Bot - Architecture Design

## 1. Creating the Knowledge Base
To create a knowledge base from merged PRs, you need a data ingestion pipeline that fetches historical data from GitHub.

**Steps:**
1.  **Fetch Merged PRs**: Use the GitHub API (REST or GraphQL) to list all merged pull requests.
2.  **Filter by Author**: Filter these PRs or the comments within them to target the specific "expert" reviewer you mentioned.
3.  **Extract Context**: For each relevant PR, extract:
    *   **Metadata**: PR Number, Title, Description, Date, Author.
    *   **Code Changes (Diffs)**: The specific lines of code changed. *Crucial*: You need the "before" and "after" context of the lines that were commented on.
    *   **Comments**: The review comments made by the expert.
4.  **Summarization (AI)**: Since raw diffs can be noisy, use an LLM to generate a short summary of *what* the code change was and *why* the comment was made. This "summary + comment" pair becomes a high-quality knowledge chunk.

## 2. Storing in a Vector Database
A Vector Database allows you to search for "semantically similar" code or problems, not just keyword matches.

**Process:**
1.  **Chunking**: Split the extracted data into meaningful chunks. A single comment on a specific block of code is one chunk.
2.  **Embedding**: Convert the text (Code Snippet + Summary + Comment) into a "vector" (a list of numbers) using an Embedding Model.
    *   *Cloud*: OpenAI `text-embedding-3-small`.
    *   *Local/Self-Hosted*: `nomic-embed-text` or `bge-m3` running via Ollama or HuggingFace.
3.  **Storage**: Store the Vector + Original Metadata in the DB.
    *   *Recommendation*: **ChromaDB** or **Qdrant** (both open source, easy to self-host via Docker). **pgvector** is great if you already use PostgreSQL.

## 3. Using AI (The "Brain")
The AI is used in two places: **Ingestion** (Summarization) and **Review** (Inference).

**The RAG (Retrieval-Augmented Generation) Flow:**
1.  **Trigger**: A new PR is opened or updated.
2.  **Analyze**: The bot reads the new code changes (diffs).
3.  **Query**: For each chunk of new code, generate an embedding and query the Vector DB: *"Has the expert commented on code looking like this before?"*
4.  **Retrieve**: The DB returns the most similar historical comments/fixes.
5.  **Generate Review**: Send the *New Code* + *Retrieved Historical Comments* to the LLM.
    *   *Prompt*: "You are an expert reviewer. Here is a piece of new code. Here are past comments made by our lead engineer on similar code. If the new code makes the same mistake, point it out and suggest the fix based on the history. If not, stay silent."

## 4. Creating the GitHub Bot (Private Repo)
Since it's a private repo, you need a **GitHub App**.

*   **Why an App?**: It has granular permissions and higher rate limits than a personal access token.
*   **Framework**: Use **Probot** (Node.js framework). It handles all the webhook verification, auth, and event listening for you.
*   **Permissions Needed**:
    *   `Pull Requests` (Read/Write) - To read diffs and post comments.
    *   `Contents` (Read) - To read code files.

## 5. Integration
The integration is event-driven via **Webhooks**.

1.  **Event**: `pull_request.opened` or `pull_request.synchronize` (new commits).
2.  **Payload**: GitHub sends JSON data to your self-hosted server.
3.  **Processing**: Your server (Probot) receives the payload, runs the RAG flow (step 3), and decides if a comment is needed.
4.  **Action**: The bot uses the GitHub API to post a review comment on the specific line of code.

## 6. Self-Hosting Strategy
You want full control and privacy. Here is the recommended Docker-based stack:

**The Stack (Docker Compose):**
1.  **App Server**: Node.js running the Probot application.
2.  **Vector Database**: ChromaDB or Qdrant (Official Docker images available).
3.  **LLM Serving (Optional but recommended for privacy)**:
    *   If you have a GPU: **Ollama** or **vLLM** running Llama 3 or Mistral.
    *   If no GPU: You might need to use an external API (OpenAI/Anthropic) *or* a very small quantized local model, but performance will vary.
4.  **Redis (Optional)**: For caching tasks if the repo is huge.

**Security**:
*   The server needs to be accessible by GitHub to receive webhooks.
*   Use a tool like **smee.io** for local development.
*   For production, use a reverse proxy (Nginx) with SSL, or a secure tunnel (Cloudflare Tunnel) if the server is behind a firewall.

---

# Proposed "MVP" Implementation Plan

1.  **Setup**: Initialize a Probot app.
2.  **Ingestion Script**: Write a script to scrape the repo's history and populate the Vector DB.
3.  **Bot Logic**: Implement the webhook handler to listen for new PRs.
4.  **RAG Logic**: Connect the bot to the Vector DB to query for context.
5.  **Deploy**: Run everything with `docker-compose up`.
