import { cp, rm, stat } from "node:fs/promises";

const source = new URL("../app/static/", import.meta.url);
const output = new URL("../dist-frontend/static/", import.meta.url);

if (!(await stat(source)).isDirectory()) {
  throw new Error("Os arquivos estaticos devem estar na pasta app/static.");
}

await rm(output, { recursive: true, force: true });
await cp(source, output, { recursive: true });

console.log("Arquivos estaticos preparados em dist-frontend/static.");
