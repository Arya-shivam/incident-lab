import pg from 'pg';
import {languages,type Attempt,type CheckResult,type ChatMessage} from '@incident-lab/shared';
import {config} from './config.js';
import {z} from 'zod';
export const db=new pg.Pool({connectionString:config.databaseUrl,max:10});
export async function migrate(){
 await db.query(`
 CREATE TABLE IF NOT EXISTS users (id uuid PRIMARY KEY, email text NOT NULL UNIQUE, password_hash text NOT NULL);
 CREATE TABLE IF NOT EXISTS auth_sessions (token_hash text PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id), expires_at timestamptz NOT NULL);
 CREATE INDEX IF NOT EXISTS auth_session_expiry ON auth_sessions(expires_at);
 CREATE TABLE IF NOT EXISTS attempts (
 id uuid PRIMARY KEY, lab_id text NOT NULL, lab_version text NOT NULL,
 status text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 notes text NOT NULL DEFAULT '', error text, preview_url text);
 ALTER TABLE attempts ADD COLUMN IF NOT EXISTS language text;
 ALTER TABLE attempts ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES users(id);
 DROP INDEX IF EXISTS one_active_attempt;
 CREATE UNIQUE INDEX IF NOT EXISTS one_active_attempt_per_user ON attempts(user_id) WHERE status IN ('provisioning','running','stopping');
 CREATE INDEX IF NOT EXISTS attempt_history_per_user ON attempts(user_id,created_at DESC);
 CREATE TABLE IF NOT EXISTS preview_access (
 token_hash text PRIMARY KEY, session_hash text NOT NULL REFERENCES auth_sessions(token_hash) ON DELETE CASCADE,
 attempt_id uuid NOT NULL REFERENCES attempts(id), ticket_expires_at timestamptz NOT NULL, redeemed_at timestamptz);
 CREATE INDEX IF NOT EXISTS preview_access_session ON preview_access(session_hash);
 CREATE TABLE IF NOT EXISTS snapshots (id uuid PRIMARY KEY, attempt_id uuid NOT NULL REFERENCES attempts(id), files jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
 CREATE TABLE IF NOT EXISTS results (
 id uuid PRIMARY KEY, attempt_id uuid NOT NULL REFERENCES attempts(id), kind text NOT NULL,
 status text NOT NULL, output text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now(),
 completed_at timestamptz, snapshot_id uuid REFERENCES snapshots(id), diff text);
 UPDATE results SET status='unavailable' WHERE status='failed' AND output LIKE 'Infrastructure error: %';
 CREATE UNIQUE INDEX IF NOT EXISTS one_active_check ON results(attempt_id) WHERE status IN ('queued','running');
 CREATE TABLE IF NOT EXISTS messages (id uuid PRIMARY KEY, attempt_id uuid NOT NULL REFERENCES attempts(id),
 role text NOT NULL, content text NOT NULL, tools jsonb NOT NULL DEFAULT '[]', created_at timestamptz NOT NULL DEFAULT now());
 CREATE TABLE IF NOT EXISTS outbox (id uuid PRIMARY KEY, payload jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), dispatched_at timestamptz);
 `);
}
const timestamp=z.union([z.date(),z.string()]).transform(value=>value instanceof Date?value.toISOString():value);
const attemptSchema=z.object({id:z.string(),lab_id:z.string(),lab_version:z.string(),language:z.enum(languages).nullable(),status:z.enum(['provisioning','running','stopping','stopped','failed']),created_at:timestamp,updated_at:timestamp,notes:z.string(),error:z.string().nullable(),preview_url:z.string().nullable()});
const resultSchema=z.object({id:z.string(),attempt_id:z.string(),kind:z.enum(['check','submission']),status:z.enum(['queued','running','passed','failed','unavailable']),output:z.string(),created_at:timestamp,completed_at:timestamp.nullable(),snapshot_id:z.string().nullable(),diff:z.string().nullable()});
const messageSchema=z.object({id:z.string(),role:z.enum(['user','assistant']),content:z.string(),tools:z.array(z.object({name:z.string(),input:z.record(z.unknown()),output:z.string()})),created_at:timestamp});
export function attemptRow(value:unknown):Attempt {
 const r=attemptSchema.parse(value);
 return {id:r.id,labId:r.lab_id,labVersion:r.lab_version,language:r.language,status:r.status,createdAt:r.created_at,updatedAt:r.updated_at,notes:r.notes,error:r.error,previewUrl:r.preview_url?`/api/attempts/${r.id}/preview`:null};
}
export function resultRow(value:unknown):CheckResult {
 const r=resultSchema.parse(value);
 return {id:r.id,attemptId:r.attempt_id,kind:r.kind,status:r.status,output:r.output,createdAt:r.created_at,completedAt:r.completed_at,snapshotId:r.snapshot_id,diff:r.diff};
}
export function messageRow(value:unknown):ChatMessage {
 const r=messageSchema.parse(value);
 return {id:r.id,role:r.role,content:r.content,tools:r.tools,createdAt:r.created_at};
}
export async function getAttempt(id:string){const r=await db.query('SELECT * FROM attempts WHERE id=$1',[id]);if(!r.rows[0])throw Object.assign(new Error('Attempt not found'),{statusCode:404});return attemptRow(r.rows[0]);}
export async function getOwnedAttempt(id:string,userId:string){const r=await db.query('SELECT * FROM attempts WHERE id=$1 AND user_id=$2',[id,userId]);if(!r.rows[0])throw Object.assign(new Error('Attempt not found'),{statusCode:404});return attemptRow(r.rows[0]);}
export async function updateAttempt(id:string,status:Attempt['status'],error:string|null=null,preview:string|null=null){await db.query('UPDATE attempts SET status=$2,error=$3,preview_url=$4,updated_at=now() WHERE id=$1',[id,status,error,preview]);}
