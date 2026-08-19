import { serve } from "@hono/node-server";
import { createDb } from "./db/client.js";
import { createApp } from "./app.js";

const port = Number(process.env.PORT ?? 3001);
const app = createApp(createDb(), { log: true });
serve({ fetch: app.fetch, port }, () => console.log(`api listening on http://localhost:${port}`));
