export type Domain = 'Backend' | 'Database' | 'Caching' | 'Frontend' | 'DevOps';
export type LabRuntime = 'node' | 'go' | 'python' | 'kubernetes';
export const languages = ['JavaScript', 'Go', 'Python', 'YAML'] as const;
export type Language = typeof languages[number];
export interface LabVariant { language: Language; runtime: LabRuntime; }
export interface Resource { title: string; url: string; }
export interface Lesson { order: number; concepts: string[]; resources: Resource[]; }
interface CardIdentity { id: string; title: string; duration: string; }
export interface DomainCard extends CardIdentity {
  kind: 'domain'; domain: Domain; runtime: LabRuntime; language: Language; stack: string[];
  summary: string; difficulty: 'Guided' | 'Intermediate' | 'Advanced'; lesson?: Lesson;
  variants?: LabVariant[];
}
export interface IncidentCard extends CardIdentity {
  kind: 'incident'; alert: string; impact: string; severity?: string;
}
export type CatalogCard = DomainCard | IncidentCard;
export interface LabBrief {
  version: string; runtime: LabRuntime; port: number; scenario: string; brief: string;
  objectives: string[]; reproduction: string[]; hints: string[];
}
export type Lab = CatalogCard & LabBrief;
export type AttemptStatus = 'provisioning' | 'running' | 'stopping' | 'stopped' | 'failed';
export interface Attempt { id: string; labId: string; labVersion: string; language: Language | null; status: AttemptStatus; createdAt: string; updatedAt: string; notes: string; error: string | null; previewUrl: string | null; }
export interface FileEntry { path: string; size: number; }
export interface WorkspaceFile { path: string; content: string; }
export interface CheckResult { id: string; attemptId: string; kind: 'check' | 'submission'; status: 'queued' | 'running' | 'passed' | 'failed' | 'unavailable'; output: string; createdAt: string; completedAt: string | null; snapshotId: string | null; diff: string | null; }
export interface ToolActivity { name: string; input: Record<string, unknown>; output: string; }
export interface ChatMessage { id: string; role: 'user' | 'assistant'; content: string; tools: ToolActivity[]; createdAt: string; }
export type ChatEvent = {type:'tool'; tool:ToolActivity} | {type:'text'; text:string} | {type:'done'; message:ChatMessage} | {type:'error'; error:string};
export interface Session { email: string; aiConfigured: boolean; aiModel: string; }
export interface Health { database: boolean; redis: boolean; docker: boolean; runtimeImage: boolean; goRuntimeImage: boolean; pythonRuntimeImage: boolean; clusterControllerImage: boolean; }
export interface ClusterInfo { name:string; context:string; namespace:string; status:'ready'|'missing'|'stopped'|'provisioning'; message:string; }
export interface Debrief { explanation: string; resources: Resource[]; }
/* Same-origin HTTP API. JSON errors: {error:string}. Auth uses an HttpOnly session cookie.
POST /api/login {email,password} -> Session
POST /api/logout -> {ok:true}
GET /api/session -> Session
GET /api/health -> Health
GET /api/labs -> CatalogCard[]
GET /api/attempts -> Attempt[]
POST /api/attempts {labId,language?} -> Attempt (202); only one active attempt per account
GET /api/attempts/:id -> Attempt
GET /api/attempts/:id/lab -> Lab (learner-facing brief for the attempt's selected language)
POST /api/attempts/:id/stop or /resume -> Attempt (202)
POST /api/attempts/:id/reset {confirm:true} -> Attempt (202); destructive, UI must confirm
PATCH /api/attempts/:id {notes} -> Attempt
GET /api/attempts/:id/files -> FileEntry[]
GET /api/attempts/:id/file?path= -> WorkspaceFile
PUT /api/attempts/:id/file {path,content} -> WorkspaceFile
GET /api/attempts/:id/logs -> {output:string}
GET /api/attempts/:id/preview -> 303 to an authenticated, per-attempt preview origin
GET /api/attempts/:id/cluster -> ClusterInfo (Kubernetes labs only; never returns credentials)
POST /api/attempts/:id/checks -> CheckResult (202)
GET /api/attempts/:id/checks -> CheckResult[]
POST /api/attempts/:id/submissions -> CheckResult (202); immutable snapshot, independent grading
Kubernetes checks inspect the current live cluster. Kubernetes submissions reproduce the saved chart in a separate disposable grading cluster.
POST /api/attempts/:id/results/:resultId/retry -> CheckResult (202); retries an unavailable run without replacing its snapshot
GET /api/attempts/:id/submissions/:resultId/debrief -> Debrief; only after a graded submission
GET /api/attempts/:id/chat -> ChatMessage[]
POST /api/attempts/:id/chat {message} -> SSE data: ChatEvent JSON, blank line separated
WS /api/attempts/:id/terminal -> server binary raw terminal bytes;
 client JSON {type:'input',data:string} or {type:'resize',cols:number,rows:number}.
Terminal reconnect starts a fresh shell; application processes survive while the lab container runs.
All edits must finish saving before checks/submission/chat context reads. Poll attempts/results while jobs run.
*/
