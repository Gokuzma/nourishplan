#!/usr/bin/env node
// Data backup for the production database, taken through the Supabase
// Management API (no Docker or pg_dump needed). See docs/backup.md.
//
//   node scripts/backup-db.mjs dump <dir>            write one JSON file per table
//   node scripts/backup-db.mjs load <dir> <schema>   load a dump into a side schema
//   node scripts/backup-db.mjs verify <dir>          load, compare with live, drop
//   node scripts/backup-db.mjs nightly <root> [keep] dump to <root>/<date>, keep the newest 14
//
// The dump holds every household's real data plus login records. Keep <dir>
// outside the repo. Nothing here prints row contents. File modes are owner-only
// where the OS honours them; on Windows restrict the folder with icacls
// (docs/backup.md).
//
// Uses SUPABASE_ACCESS_TOKEN + VITE_SUPABASE_URL from .env.local.

import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
// Login records needed to re-attach households to their users.
const AUTH_TABLES = ['users', 'identities']
const CHUNK_ROWS = 200

function loadEnv() {
  const env = {}
  for (const line of fs.readFileSync(path.join(here, '..', '.env.local'), 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/)
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
  if (!env.SUPABASE_ACCESS_TOKEN || !env.VITE_SUPABASE_URL) {
    throw new Error('SUPABASE_ACCESS_TOKEN and VITE_SUPABASE_URL must be set in .env.local')
  }
  return env
}

const env = loadEnv()
const ref = new URL(env.VITE_SUPABASE_URL).hostname.split('.')[0]

// The management API allows only so many queries a minute (429), and now and
// then answers 5xx: wait and try again, up to six times
async function sql(query) {
  for (let attempt = 1; ; attempt++) {
    const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.SUPABASE_ACCESS_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query }),
      signal: AbortSignal.timeout(60000),
    })
    const text = await r.text()
    if (r.ok) return JSON.parse(text)
    if ((r.status !== 429 && r.status < 500) || attempt >= 6) throw new Error(`SQL failed (${r.status}): ${text.slice(0, 300)}`)
    await new Promise(done => setTimeout(done, 10000 * attempt))
  }
}

const lit = s => `'${String(s).replace(/'/g, "''")}'`
const ident = s => `"${String(s).replace(/"/g, '""')}"`
const fileFor = (schema, table) => `${schema}.${table}.json`

async function dump(dir) {
  if (fs.existsSync(dir) && fs.readdirSync(dir).length > 0) throw new Error(`${dir} is not empty`)
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  const publicTables = (await sql(
    "select tablename from pg_tables where schemaname = 'public' order by tablename",
  )).map(r => r.tablename)
  const tables = [
    ...publicTables.map(table => ({ schema: 'public', table })),
    ...AUTH_TABLES.map(table => ({ schema: 'auth', table })),
  ]
  const manifest = { takenAt: new Date().toISOString(), project: ref, commit: '', tables: [] }
  try {
    manifest.commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: path.join(here, '..') }).toString().trim()
  } catch { /* not a git checkout */ }
  for (const { schema, table } of tables) {
    const [{ rows }] = await sql(
      `select coalesce(json_agg(t), '[]'::json) as rows from ${ident(schema)}.${ident(table)} t`,
    )
    fs.writeFileSync(path.join(dir, fileFor(schema, table)), JSON.stringify(rows), { mode: 0o600 })
    manifest.tables.push({ schema, table, rows: rows.length })
    console.log(`${schema}.${table}: ${rows.length} rows`)
  }
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2), { mode: 0o600 })
  const total = manifest.tables.reduce((n, t) => n + t.rows, 0)
  console.log(`\n${manifest.tables.length} tables, ${total} rows -> ${dir}`)
}

function readManifest(dir) {
  return JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'))
}

// Side tables are named <schema>__<table> and copy the live table's columns
// (plain columns, no constraints), so a load never touches live data.
const sideName = (schema, table) => `${schema}__${table}`

async function load(dir, sideSchema) {
  if (!/^[a-z][a-z0-9_]*$/.test(sideSchema) || ['public', 'auth', 'storage'].includes(sideSchema)) {
    throw new Error(`"${sideSchema}" is not a usable side schema name`)
  }
  const manifest = readManifest(dir)
  await sql(`create schema ${ident(sideSchema)}`)
  for (const { schema, table } of manifest.tables) {
    const side = `${ident(sideSchema)}.${ident(sideName(schema, table))}`
    await sql(`create table ${side} (like ${ident(schema)}.${ident(table)})`)
    const rows = JSON.parse(fs.readFileSync(path.join(dir, fileFor(schema, table)), 'utf8'))
    for (let i = 0; i < rows.length; i += CHUNK_ROWS) {
      const chunk = JSON.stringify(rows.slice(i, i + CHUNK_ROWS))
      await sql(`insert into ${side} select * from json_populate_recordset(null::${side}, ${lit(chunk)}::json)`)
    }
  }
  return manifest
}

async function verify(dir) {
  const sideSchema = `backup_verify_${Date.now()}`
  let failed = 0
  try {
    const manifest = await load(dir, sideSchema)
    for (const { schema, table, rows } of manifest.tables) {
      const live = `${ident(schema)}.${ident(table)}`
      const side = `${ident(sideSchema)}.${ident(sideName(schema, table))}`
      const [r] = await sql(`select
        (select count(*) from ${side})::int as loaded,
        (select count(*) from (select to_jsonb(t) from ${live} t except select to_jsonb(s) from ${side} s) d)::int as live_only,
        (select count(*) from (select to_jsonb(s) from ${side} s except select to_jsonb(t) from ${live} t) d)::int as backup_only`)
      const ok = r.loaded === rows && r.live_only === 0 && r.backup_only === 0
      if (!ok) failed += 1
      console.log(`${ok ? 'ok  ' : 'DIFF'} ${schema}.${table}: ${rows} dumped, ${r.loaded} loaded, ${r.live_only} live-only, ${r.backup_only} backup-only`)
    }
  } finally {
    await sql(`drop schema if exists ${ident(sideSchema)} cascade`)
  }
  console.log(failed === 0
    ? '\nEvery table loads back and matches the live database.'
    : `\n${failed} table(s) differ from live (rows changed since the dump, or a load problem).`)
  if (failed > 0) process.exitCode = 1
}

// The scheduled copy: a dump into <root>/<date>, keeping the newest `keep`.
// A line goes in <root>/backup.log either way; on failure a notification too
// (macOS), since nobody watches it run.
async function nightly(root, keep) {
  fs.mkdirSync(root, { recursive: true, mode: 0o700 })
  const logLine = line => fs.appendFileSync(path.join(root, 'backup.log'), `${new Date().toISOString()} ${line}\n`, { mode: 0o600 })
  const dated = name => /^\d{4}-\d{2}-\d{2}(-\d+)?$/.test(name)
  try {
    const day = new Date().toLocaleDateString('en-CA')
    let name = day
    for (let n = 2; fs.existsSync(path.join(root, name)); n++) name = `${day}-${n}`
    await dump(path.join(root, name))
    const manifest = readManifest(path.join(root, name))
    const count = table => manifest.tables.find(t => t.schema === 'public' && t.table === table)?.rows ?? 0
    // An empty copy means a problem reading, not that the data is gone: keep the old ones
    if (count('recipes') === 0 || count('households') === 0) throw new Error(`copy ${name} has no recipes or households`)
    const old = fs.readdirSync(root).filter(dated).sort().reverse().slice(keep)
    for (const dir of old) fs.rmSync(path.join(root, dir), { recursive: true, force: true })
    const total = manifest.tables.reduce((n, t) => n + t.rows, 0)
    logLine(`ok ${name}: ${manifest.tables.length} tables, ${total} rows, ${count('recipes')} recipes${old.length ? `; removed ${old.join(', ')}` : ''}`)
  } catch (error) {
    logLine(`FAILED ${error.message}`)
    try {
      execFileSync('osascript', ['-e', `display notification ${JSON.stringify(`Last night's backup failed: ${error.message.slice(0, 120)}`)} with title "NourishPlan backup"`])
    } catch { /* not macOS, or notifications off */ }
    throw error
  }
}

const [cmd, dir, extra] = process.argv.slice(2)
if (cmd === 'dump' && dir) await dump(path.resolve(dir))
else if (cmd === 'nightly' && dir) await nightly(path.resolve(dir), Number(extra ?? 14))
else if (cmd === 'load' && dir && extra) {
  await load(path.resolve(dir), extra)
  console.log(`Loaded into schema ${extra}. Drop it when done: drop schema ${extra} cascade;`)
} else if (cmd === 'verify' && dir) await verify(path.resolve(dir))
else {
  console.log('usage: node scripts/backup-db.mjs dump <dir> | nightly <root> [keep] | load <dir> <schema> | verify <dir>')
  process.exitCode = 1
}
