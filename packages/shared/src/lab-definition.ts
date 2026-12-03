import type { DomainCard, IncidentCard, LabBrief, LabVariant, Resource } from './index.js';
export interface VariantDefinition extends LabVariant { entrypoint: string[]; }
export interface LabDefinition extends Omit<DomainCard, 'kind' | 'variants'>, LabBrief {
  variants?: VariantDefinition[];
  incident?: Pick<IncidentCard, 'alert' | 'impact' | 'severity'>;
  resources?: Resource[];
  services: ('postgres' | 'redis')[];
  entrypoint: string[];
  grader: string;
  explanation: string;
  gradeTimeoutSeconds?: number;
  cluster?: { chart: string; release: string; namespace: string };
}
/* One manifest per labs/<id>/lab.json. Candidate files: starter/. Reference replacements: solution/.
Private grading entry: grade.mjs; optional private/** files are copied into /grader/private/.
For alternate languages, manifest variants specify language, runtime and entrypoint. Their source
and reference replacements live at variants/<lowercase-language>/starter/ and solution/.
The root remains the primary language; all choices share the brief, services, and grader.
Use incident {alert,impact,severity?} for the 3 AM catalog; keep titles, impact and the brief spoiler-free.
Root resources are shown on debrief reveal. Exit grading with 0 for pass, 1 for a behavioral failure,
or another status when the grader cannot produce a verdict.
runtime node -> incident-lab-runtime:local; go -> incident-lab-go:local; python -> incident-lab-python:local.
Each image has Node for bridge/grading, USER node, /workspace, /opt/lab/node_modules (pg, redis).
Go has a C compiler for -race and compiler/module caches; Python provides python3.
An empty entrypoint is an intentional terminal-only exercise. port 0 means no browser preview.
Services env: DATABASE_URL=postgres://lab:lab@postgres:5432/lab, REDIS_URL=redis://redis:6379,
PORT=3000, HOST=0.0.0.0. App entrypoints initialize their schemas.
Grading uses a fresh snapshot, separate app/services and checker. TARGET_URL=http://app:3000.
The checker can import /workspace modules. Go graders can copy /grader/private/*.go into workspace
and run real go test; source files in the isolated checker are writable, never the live attempt.
Use gradeTimeoutSeconds 180 for Go cold compilation. Avoid internet-dependent module installation
where possible; pinned Go DB dependency github.com/jackc/pgx/v5@v5.7.5 is preloaded in the Go image.
runtime kubernetes -> ordinary unprivileged workspace plus a unique kind cluster controlled by
incident-lab-controller:local. KUBECONFIG=/run/cluster/config is outside AI/source access.
Kubernetes live checks inspect the existing cluster. Submission grading creates another temporary
cluster from the immutable chart snapshot and removes it afterward. Stop deletes the live cluster
but retains source; Resume recreates cluster state from saved chart files. Reset restores starter.
*/
