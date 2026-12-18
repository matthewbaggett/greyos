// Download the Alpine image for the demo. unkernel checks size and SHA-256.
// The file is named .bin so that web servers do not compress it (the browser reads it with ranges).
import { fetchDistro } from "unkernel/node";
import { copyFileSync, mkdirSync } from "node:fs";
mkdirSync("public/distros", { recursive: true });
copyFileSync(await fetchDistro("alpine"), "public/distros/alpine.bin");
console.log("alpine image ready");
