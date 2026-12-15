// Serve the built single file and walk it, so the walk always runs the bytes that get pushed.
import { spawn } from 'node:child_process';
const walk = process.argv[2];
if (!walk) throw Error('usage: node scripts/walk-built.mjs qa/pilot/<walk>.mjs');
const port = 8899;
const server = spawn('python3', ['-m', 'http.server', String(port), '--directory', '/downloads'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 1200));
const run = spawn(process.execPath, [walk], {
  stdio: 'inherit',
  env: { ...process.env, WALK_BASE: `http://127.0.0.1:${port}/index-feedback.html` },
});
const code = await new Promise((r) => run.on('exit', r));
server.kill('SIGKILL');
process.exit(code);
