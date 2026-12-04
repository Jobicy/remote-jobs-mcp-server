#!/usr/bin/env node
import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { ListToolsRequestSchema, CallToolRequestSchema, ListResourcesRequestSchema, ListResourceTemplatesRequestSchema, ReadResourceRequestSchema } from '@modelcontextprotocol/sdk/types.js';

const MCP_URL = 'https://jobicy.com/mcp';
const { version: VERSION } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

export function createMcpProxy(upstream) {
  const server = new Server(
    { name: 'Jobicy Remote Jobs', version: VERSION },
    { capabilities: { tools: {}, resources: {} } }
  );

  server.setRequestHandler(ListToolsRequestSchema, (request, extra) => upstream.listTools(request.params, { signal: extra.signal }));
  server.setRequestHandler(CallToolRequestSchema, (request, extra) => upstream.callTool(request.params, undefined, { signal: extra.signal }));
  server.setRequestHandler(ListResourcesRequestSchema, (request, extra) => upstream.listResources(request.params, { signal: extra.signal }));
  server.setRequestHandler(ListResourceTemplatesRequestSchema, (request, extra) => upstream.listResourceTemplates(request.params, { signal: extra.signal }));
  server.setRequestHandler(ReadResourceRequestSchema, (request, extra) => upstream.readResource(request.params, { signal: extra.signal }));

  return server;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 1 && ['--version', '-v'].includes(args[0])) {
    console.log(VERSION);
    return;
  }
  if (args.length === 1 && ['--help', '-h'].includes(args[0])) {
    console.log(`Jobicy MCP bridge ${VERSION}\n\nUsage: jobicy-mcp [--help | --version]\n\nConnects an MCP client over STDIO to ${MCP_URL}.\nNo API key, Jobicy account, configuration, or local HTTP port is required.\nAdd this command to your MCP client; running it alone waits for MCP input.\nDocumentation: https://jobicy.com/agents`);
    return;
  }
  if (args.length) throw new Error('Unknown arguments. Use --help for usage.');
  const upstream = new Client(
    { name: 'Jobicy STDIO Bridge', version: VERSION },
    { capabilities: {} }
  );
  await upstream.connect(new StreamableHTTPClientTransport(new URL(MCP_URL)), { timeout: 20_000 });
  const server = createMcpProxy(upstream);
  let closing;
  const close = () => closing ??= Promise.allSettled([server.close(), upstream.close()]);
  process.once('SIGINT', close);
  process.once('SIGTERM', close);
  process.stdin.once('end', close);
  server.onclose = () => { void upstream.close(); };
  try { await server.connect(new StdioServerTransport()); }
  catch (error) { await close(); throw error; }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error('Could not connect to Jobicy MCP:', error.message);
    process.exitCode = 1;
  });
}
