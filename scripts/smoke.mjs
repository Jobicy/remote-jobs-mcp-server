import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const args = process.env.JOBICY_SMOKE_PACKAGE
  ? [process.env.JOBICY_SMOKE_NPM_CLI, 'exec', '--yes', '--package', process.env.JOBICY_SMOKE_PACKAGE, '--', 'jobicy-mcp']
  : [fileURLToPath(new URL('../server.js', import.meta.url))];
if (args.some(value => typeof value !== 'string')) throw new Error('Set JOBICY_SMOKE_NPM_CLI when testing a packed npm release.');
const transport = new StdioClientTransport({ command: process.execPath, args, cwd: root, stderr: 'pipe' });
let stderr = '';
transport.stderr?.on('data', chunk => { stderr += chunk; });
const bridge = new Client({ name: 'Jobicy npm bridge smoke', version: '1.0.0' }, { capabilities: {} });
const remote = new Client({ name: 'Jobicy bridge contract check', version: '1.0.0' }, { capabilities: {} });
let checks = 0;
const check = async (name, action) => { await action(); checks++; console.log('PASS ' + name); };
async function call(name, input) {
  await sleep(600);
  const result = await bridge.callTool({ name, arguments: input });
  assert.ok(!result.isError, JSON.stringify(result.content));
  assert.ok(result.structuredContent, name + ' omitted structuredContent');
  return result.structuredContent;
}
try {
  await remote.connect(new StreamableHTTPClientTransport(new URL('https://jobicy.com/mcp')));
  await bridge.connect(transport);
  await check('tool schemas agree with the hosted server', async () => {
    const [a,b] = await Promise.all([remote.listTools(), bridge.listTools()]);
    assert.deepEqual(a.tools,b.tools);
    assert.equal(b.tools.length,15);
  });
  let jobs;
  await check('first search returns canonical compact jobs', async () => {
    const data = await call('search_jobs', { limit: 3, order: 'newest' });
    assert.ok(data.jobs.length >= 2);
    assert.equal(data.jobCount,data.jobs.length);
    for(const job of data.jobs) assert.equal(new URL(job.url).hostname,'jobicy.com');
    jobs = data.jobs;
  });
  await check('full job details', async () => {
    const data = await call('get_job',{ id: jobs[0].id });
    assert.equal(data.job.id,jobs[0].id);
    assert.ok(data.job.jobDescription.length > 10);
  });
  await check('batch retrieval preserves a partial error', async () => {
    const data = await call('get_jobs_by_ids',{ids:[jobs[0].id,Number.MAX_SAFE_INTEGER]});
    assert.equal(data.jobCount,1);
    assert.equal(data.errorCount,1);
    assert.equal(data.results[0].status,'active');
    assert.equal(data.results[1].status,'unknown');
  });
  await check('comparison returns compact rows and salary groups', async () => {
    const data = await call('compare_jobs',{ids:jobs.slice(0,2).map(j=>j.id)});
    assert.equal(data.jobCount,2);
    assert.equal(data.errorCount,0);
    assert.ok(Array.isArray(data.salaryComparison.groups));
    assert.ok(data.jobs.every(job=>!('jobDescription' in job)));
  });
  await check('statuses preserve active versus unknown', async () => {
    const data = await call('get_job_statuses',{ids:[jobs[0].id,Number.MAX_SAFE_INTEGER]});
    assert.deepEqual(data.jobs.map(job=>job.status),['active','unknown']);
  });
  await check('onlyWithPay keeps positive numeric salary bounds', async () => {
    const data = await call('search_jobs',{limit:20,onlyWithPay:true,order:'newest'});
    assert.ok(data.jobs.every(job=>[job.salaryMin,job.salaryMax].some(value=>typeof value==='number' && value>0)));
    assert.equal(data.hasMore,data.nextCursor!==null);
  });
  await check('filter dictionaries', async () => {
    const types = await call('list_taxonomies',{type:'job_types'});
    const levels = await call('list_taxonomies',{type:'job_levels'});
    assert.deepEqual(types.terms.map(t=>t.slug).sort(),['contract','full-time','internship','part-time']);
    assert.deepEqual(levels.terms.map(t=>t.slug).sort(),['director','entry-level','junior','midweight','senior']);
  });
  await check('resource templates and full job resource', async () => {
    const templates = await bridge.listResourceTemplates();
    assert.ok(templates.resourceTemplates.some(t=>t.uriTemplate==='jobicy://jobs/{id}'));
    const resource = await bridge.readResource({uri:'jobicy://jobs/'+jobs[0].id});
    assert.equal(JSON.parse(resource.contents[0].text).job.id,jobs[0].id);
  });
  console.log(JSON.stringify({checks,failures:0,mode:process.env.JOBICY_SMOKE_PACKAGE?'npm-package':'source'}));
} catch(error) {
  console.error(error.message);
  if(stderr) console.error(stderr);
  process.exitCode=1;
} finally {
  await Promise.allSettled([bridge.close(),remote.close()]);
}
