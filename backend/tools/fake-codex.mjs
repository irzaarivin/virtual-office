#!/usr/bin/env node
// Stand-in for `codex` emitting the same JSONL shape as `codex exec --json`, incl. `resume <id>`.
// Try the whole stack without Codex:  npm run demo
// FAKE_LINGER_MS keeps the process alive after turn.completed. Prompts containing "fail" end in turn.failed; containing "slow" take ~10 s per step (to test Stop).
const args = process.argv.slice(2);
if (args[0] === '--version') { console.log('codex-cli 0.0.0-fake'); process.exit(0); }
const ri = args.indexOf('resume');
const resumeId = ri >= 0 ? args[ri + 1] : null;
const prompt = args.at(-1) ?? '';
const out = (o) => console.log(JSON.stringify(o));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const step = /slow/i.test(prompt) ? 10000 : Number(process.env.FAKE_STEP_MS) || 1500;

if (resumeId === 'missing-thread') { console.error('Error: no saved session found'); process.exit(1); }
out({ type: 'thread.started', thread_id: resumeId || 'fake-' + Math.random().toString(36).slice(2, 10) });
out({ type: 'turn.started' });
await sleep(step);
out({ type: 'item.completed', item: { id: 'i0', type: 'reasoning', text: 'Merencanakan perubahan' } });
await sleep(step);
out({ type: 'item.started', item: { id: 'i1', type: 'command_execution', command: 'npm test', status: 'in_progress' } });
await sleep(step);
if (/fail/i.test(prompt)) { out({ type: 'turn.failed', error: { message: 'Tes gagal (3)' } }); process.exit(1); }
out({ type: 'item.completed', item: { id: 'i2', type: 'file_change', changes: [{ path: 'src/app.js', kind: 'update' }], status: 'completed' } });
await sleep(step);
out({ type: 'item.completed', item: { id: 'i3', type: 'agent_message', text: `Selesai: ${prompt}${resumeId ? ' (sesi dilanjutkan)' : ''}` } });
out({ type: 'turn.completed', usage: { input_tokens: 100, output_tokens: 20 } });
await sleep(Number(process.env.FAKE_LINGER_MS) || 0); // real Codex can take a while to exit after the turn
