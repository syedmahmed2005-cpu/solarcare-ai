// n8n public API helper (automation): lists, creates/updates, activates, exports and deploys the
// SolarCare workflows, on the local Docker n8n or (with --railway) on the Railway n8n.
// Keys come from automation/.env and are never printed.
// Usage (from the project folder):
//   node automation/n8n-api.mjs list
//   node automation/n8n-api.mjs push automation/n8n-workflows/send-whatsapp.json   (create or update by name)
//   node automation/n8n-api.mjs activate <id> | deactivate <id>
//   node automation/n8n-api.mjs export            (writes every workflow to automation/n8n-workflows/)
//   node automation/n8n-api.mjs deploy --railway  (all workflows to the Railway n8n, see deploy() below)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const exportDir = path.join(here, 'n8n-workflows');
const args = process.argv.slice(2);
const railway = args.includes('--railway');
const [command, arg] = args.filter((a) => a !== '--railway');

// Reads automation/.env into an object (values stay in memory only).
function readEnv() {
  const text = fs.readFileSync(path.join(here, '.env'), 'utf8');
  return Object.fromEntries(
    text
      .split(/\r?\n/)
      .filter((l) => l && !l.startsWith('#') && l.includes('='))
      .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
  );
}

// Local: N8N_API_KEY + http://localhost:5678. --railway: RAILWAY_N8N_URL + RAILWAY_N8N_API_KEY
// (and RAILWAY_INTERNAL_API_KEY when production uses its own internal key).
const fileEnv = readEnv();
const BASE = (railway ? fileEnv.RAILWAY_N8N_URL : process.env.N8N_URL || 'http://localhost:5678')?.replace(/\/$/, '');
const apiKey = railway ? fileEnv.RAILWAY_N8N_API_KEY : fileEnv.N8N_API_KEY;
const internalKey = (railway && fileEnv.RAILWAY_INTERNAL_API_KEY) || fileEnv.INTERNAL_API_KEY;
if (!BASE) throw new Error('RAILWAY_N8N_URL is missing in automation/.env');
if (!apiKey) throw new Error(`${railway ? 'RAILWAY_N8N_API_KEY' : 'N8N_API_KEY'} is missing in automation/.env`);

// Calls the n8n public API and returns the JSON body (throws with the n8n message on errors).
export async function n8n(method, url, body) {
  const res = await fetch(`${BASE}/api/v1${url}`, {
    method,
    headers: { 'X-N8N-API-KEY': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    // n8n serves an HTML page while it is still starting up.
    throw new Error(`n8n ${method} ${url} -> ${res.status}: not a JSON answer (is n8n still starting?)`);
  }
  if (!res.ok) throw new Error(`n8n ${method} ${url} -> ${res.status}: ${data.message || text}`);
  return data;
}

// File name for a workflow export, e.g. "Send WhatsApp" -> send-whatsapp.json.
const fileNameFor = (name) => `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.json`;

// Only the fields the API accepts when creating or updating a workflow.
const writable = (wf) => ({ name: wf.name, nodes: wf.nodes, connections: wf.connections, settings: wf.settings || {} });

// Lists all workflows (follows pagination).
async function allWorkflows() {
  const list = [];
  let cursor = '';
  do {
    const page = await n8n('GET', `/workflows?limit=100${cursor ? `&cursor=${cursor}` : ''}`);
    list.push(...page.data);
    cursor = page.nextCursor || '';
  } while (cursor);
  return list;
}

// Writes every workflow to automation/n8n-workflows/<name>.json (stable fields only).
async function exportAll() {
  fs.mkdirSync(exportDir, { recursive: true });
  for (const summary of await allWorkflows()) {
    const wf = await n8n('GET', `/workflows/${summary.id}`);
    const file = path.join(exportDir, fileNameFor(wf.name));
    const stable = { id: wf.id, name: wf.name, active: wf.active, ...writable(wf) };
    fs.writeFileSync(file, `${JSON.stringify(stable, null, 2)}\n`);
    console.log(`exported ${wf.name} -> automation/n8n-workflows/${path.basename(file)}`);
  }
}

// Creates the workflow in the file, or updates the existing one with the same name.
async function push(file) {
  const wf = JSON.parse(fs.readFileSync(file, 'utf8'));
  const existing = (await allWorkflows()).find((w) => w.name === wf.name);
  const saved = existing
    ? await n8n('PUT', `/workflows/${existing.id}`, writable(wf))
    : await n8n('POST', '/workflows', writable(wf));
  console.log(`${existing ? 'updated' : 'created'} "${saved.name}" (id ${saved.id})`);
  return saved;
}

const CREDENTIAL_NAME = 'SolarCare internal key';

// Returns the id of the "SolarCare internal key" Header Auth credential on this n8n, creating it
// (header X-Internal-Key) when no workflow there uses it yet.
async function internalKeyCredentialId(remoteWorkflows) {
  for (const summary of remoteWorkflows) {
    const wf = await n8n('GET', `/workflows/${summary.id}`);
    for (const node of wf.nodes) {
      const cred = node.credentials?.httpHeaderAuth;
      if (cred?.name === CREDENTIAL_NAME) return cred.id;
    }
  }
  if (!internalKey) throw new Error('INTERNAL_API_KEY is missing in automation/.env');
  const created = await n8n('POST', '/credentials', {
    name: CREDENTIAL_NAME,
    type: 'httpHeaderAuth',
    data: { name: 'X-Internal-Key', value: internalKey },
  });
  console.log(`created credential "${CREDENTIAL_NAME}"`);
  return created.id;
}

// Ids of the sub-workflows a workflow calls (Execute Workflow nodes).
const calledIds = (wf) => wf.nodes.map((n) => n.parameters?.workflowId?.value).filter(Boolean);

// Copies every workflow in automation/n8n-workflows/ to this n8n (create or update by name).
// A new n8n gives new ids, so the Send WhatsApp sub-workflow id and the internal-key credential id
// are replaced with the ids on this n8n. Called workflows go first, then the files marked active
// are published (Send WhatsApp first, as n8n requires); the others are left inactive.
async function deploy() {
  const files = fs.readdirSync(exportDir).filter((f) => f.endsWith('.json'));
  const local = files.map((f) => JSON.parse(fs.readFileSync(path.join(exportDir, f), 'utf8')));
  const calledByOthers = new Set(local.flatMap(calledIds));
  local.sort((a, b) => Number(calledByOthers.has(b.id)) - Number(calledByOthers.has(a.id)));

  const remote = await allWorkflows();
  const credentialId = await internalKeyCredentialId(remote);
  const idMap = {}; // local workflow id -> id on this n8n

  for (const wf of local) {
    for (const node of wf.nodes) {
      const ref = node.parameters?.workflowId;
      if (ref?.value && idMap[ref.value]) ref.value = idMap[ref.value];
      if (node.credentials?.httpHeaderAuth?.name === CREDENTIAL_NAME) node.credentials.httpHeaderAuth.id = credentialId;
    }
    const existing = remote.find((w) => w.name === wf.name);
    const saved = existing
      ? await n8n('PUT', `/workflows/${existing.id}`, writable(wf))
      : await n8n('POST', '/workflows', writable(wf));
    idMap[wf.id] = saved.id;
    console.log(`${existing ? 'updated' : 'created'} "${saved.name}" (id ${saved.id})`);
  }

  for (const wf of local) {
    const id = idMap[wf.id];
    if (wf.active) {
      await n8n('POST', `/workflows/${id}/activate`);
      console.log(`published "${wf.name}"`);
    } else if (remote.find((w) => w.id === id)?.active) {
      await n8n('POST', `/workflows/${id}/deactivate`);
      console.log(`deactivated "${wf.name}" (inactive in the export)`);
    }
  }
}

if (command === 'list') {
  for (const w of await allWorkflows()) console.log(`${w.id}  ${w.active ? 'active  ' : 'inactive'}  ${w.name}`);
} else if (command === 'push') {
  await push(arg);
} else if (command === 'activate' || command === 'deactivate') {
  const w = await n8n('POST', `/workflows/${arg}/${command}`);
  console.log(`${w.name} is now ${w.active ? 'active' : 'inactive'}`);
} else if (command === 'export') {
  await exportAll();
} else if (command === 'deploy') {
  await deploy();
} else if (command) {
  console.log('Commands: list | push <file> | activate <id> | deactivate <id> | export | deploy  (add --railway for the Railway n8n)');
}
