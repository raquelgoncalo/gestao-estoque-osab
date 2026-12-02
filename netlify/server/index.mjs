import { fileURLToPath } from "node:url";
import { createApp } from "./app.mjs";

const port = Number(process.env.PORT ?? 3000);
const app = createApp({
  templateDirectory: fileURLToPath(new URL("../../app/templates/", import.meta.url)),
  staticDirectory: fileURLToPath(new URL("../../app/static/", import.meta.url)),
});

app.listen(port, "127.0.0.1", () => console.log(`OSAB em http://localhost:${port}`));
