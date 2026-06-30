import cron from "node-cron";
import { runIngestion } from "./scripts/ingest";
import dotenv from "dotenv";

dotenv.config();

console.log("Starting Weekly PR Ingestion Scheduler...");
console.log("Schedule: Every Saturday at 2:00 AM");

// Schedule task to run at 2:00 AM every Saturday
cron.schedule("0 2 * * 6", async () => {
    console.log("Running weekly ingestion job...");
    try {
        // Look back 8 days to ensure we cover the full week plus a buffer
        await runIngestion(8);
        console.log("Weekly ingestion job completed successfully.");
    } catch (error) {
        console.error("Weekly ingestion job failed:", error);
    }
});
