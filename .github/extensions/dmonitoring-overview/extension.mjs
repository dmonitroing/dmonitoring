import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { createCanvas, joinSession } from "@microsoft/copilot-sdk/extension";
import manifest from "./extension.json" with { type: "json" };

const servers = new Map();
const renderer = await readFile(new URL("./index.html", import.meta.url), "utf8");

async function startServer() {
    const server = createServer((req, res) => {
        if (req.method !== "GET" || req.url !== "/") {
            res.writeHead(404);
            res.end("Not found");
            return;
        }

        res.writeHead(200, {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store",
        });
        res.end(renderer);
    });

    await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
    });

    const address = server.address();
    if (!address || typeof address === "string") {
        server.close();
        throw new Error("Could not determine the canvas server address");
    }

    return { server, url: `http://127.0.0.1:${address.port}/` };
}

const actionHandlers = {
    get_check_flow: () => ({
        schedule: "The scheduled route is configured to run once a minute when deployed on Vercel.",
        route: "GET /api/cron/check-monitors requires the CRON_SECRET bearer token.",
        selection: "The route selects up to 100 monitors that have never been checked or were last checked over 60 seconds ago.",
        check: "HTTP monitors request their URL; TCP monitors connect to their configured port (443 by default).",
        status: "A successful check sets the monitor to UP; a failed check sets it to DOWN and records the error.",
        notifications: "Email and Telegram notifications are sent when a monitor changes state to or from DOWN.",
        sources: [
            "app/api/cron/check-monitors/route.ts",
            "lib/monitoring.ts",
            "prisma/schema.prisma",
        ],
    }),
};

const [declaration] = manifest.canvases;

await joinSession({
    canvases: {
        definitions: [
            createCanvas({
                ...declaration,
                actions: declaration.actions?.map((action) => {
                    const handler = actionHandlers[action.name];
                    if (typeof handler !== "function") {
                        throw new Error(`No handler for action "${action.name}" declared in extension.json`);
                    }
                    return { ...action, handler };
                }),
                open: async ({ instanceId }) => {
                    let entry = servers.get(instanceId);
                    if (!entry) {
                        entry = await startServer();
                        servers.set(instanceId, entry);
                    }
                    return { title: declaration.displayName, url: entry.url };
                },
                onClose: async ({ instanceId }) => {
                    const entry = servers.get(instanceId);
                    if (!entry) return;

                    servers.delete(instanceId);
                    await new Promise((resolve, reject) => {
                        entry.server.close((error) => error ? reject(error) : resolve());
                    });
                },
            }),
        ],
    },
});
