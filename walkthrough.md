# GitHub PR Knowledge Base (MCP Server) - Walkthrough

This guide explains how to set up and use your self-hosted PR Knowledge Base MCP Server.

## Prerequisites
- **Docker & Docker Compose** installed.
- **Node.js** (v18+) installed.
- **OpenAI API Key**.
- **GitHub Token** (if you want to post comments).

## 1. Configure Environment
1.  Copy `.env.example` to `.env`:
    ```bash
    cp .env.example .env
    ```
2.  Fill in the values:
    *   `OPENAI_API_KEY`: Your OpenAI key.
    *   `GITHUB_TOKEN`: Your GitHub Personal Access Token (required for ingestion and posting comments).
    *   `TARGET_REPO_OWNER`: The owner of the repo to ingest (e.g., `my-org`).
    *   `TARGET_REPO_NAME`: The repo name (e.g., `my-private-repo`).
    *   `EXPERT_USERNAME`: The GitHub username of the expert reviewer to learn from.
    *   `EXPERT_USERNAME`: The GitHub username of the expert reviewer to learn from.
    *   **Qdrant Setup**:
        *   `QDRANT_URL`: `http://localhost:6333` (default) or your cloud URL.
        *   `QDRANT_API_KEY`: Your API key (if using cloud).
    *   **Ollama Setup (Optional)**:
        *   `USE_OLLAMA=true`
        *   `OLLAMA_BASE_URL=http://localhost:11434/v1`
        *   `LLM_MODEL=llama3`
        *   `EMBEDDING_MODEL=nomic-embed-text`

## 2. Start Infrastructure
Start the Vector Database (Qdrant) and Ollama:
```bash
docker compose up -d
```
*Note: If you are using Qdrant Cloud and local Ollama, you don't need to run `docker compose`.*

### Pull Models (if using Dockerized Ollama)
```bash
docker compose exec ollama ollama pull llama3
docker compose exec ollama ollama pull nomic-embed-text
```

## 3. Ingest Historical Data
Run the ingestion script to fetch merged PRs, extract expert comments, and populate the knowledge base:
```bash
pnpm run ingest
```
*Note: This may take a while depending on the number of PRs.*

### Automated Weekly Updates
To keep your knowledge base up-to-date, you can run the scheduler. It runs every Saturday at 2:00 AM and fetches PRs merged in the last week.

```bash
pnpm run scheduler
```
*You can run this in a separate terminal or add it to your process manager (e.g., PM2).*

## 4. Connect to Cursor (MCP)
You can connect this knowledge base directly to Cursor to get real-time feedback while coding.

1.  **Open Cursor Settings** > **Features** > **MCP**.
2.  **Add New MCP Server**:
    *   **Name**: `PR Knowledge Base`
    *   **Type**: `command`
    *   **Command**: `pnpm start` (Run this from the project root).
3.  **Use it**:
    *   Select some code in Cursor.
    *   Ask: *"Check this diff against our knowledge base"*
    *   Ask: *"Post a comment on PR #123 saying 'Good job'"* (if you want to take action).

## 5. Available Tools
The MCP server exposes the following tools:
*   `query_knowledge_base(query)`: Search for similar past comments.
*   `review_diff(diff, context)`: Get an AI review of a code diff based on expert history.
*   `post_comment(owner, repo, pull_number, body, ...)`: Post a comment to a GitHub PR.
