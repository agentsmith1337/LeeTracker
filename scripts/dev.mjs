import { networkInterfaces } from "node:os";
import { spawn } from "node:child_process";

const PORT = process.env.PORT || "3000";

function lanIPv4() {
  const ips = [];
  for (const faces of Object.values(networkInterfaces())) {
    for (const face of faces ?? []) {
      if (face.family === "IPv4" && !face.internal) {
        ips.push(face.address);
      }
    }
  }
  return ips;
}

console.log("");
console.log("  LeeTrack dev server");
console.log("  -------------------");
console.log(`  Local:   http://localhost:${PORT}`);
for (const ip of lanIPv4()) {
  console.log(`  Network: http://${ip}:${PORT}`);
}
console.log("  (Do NOT open http://0.0.0.0 — browsers cannot load that address)");
console.log("");

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: "inherit",
      shell: true,
      env: process.env,
    });
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} exited with ${code}`));
    });
  });
}

await run("npx", ["prisma", "generate"]);
await run("npx", ["next", "dev", "--hostname", "0.0.0.0", "--port", PORT]);
