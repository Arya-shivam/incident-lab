import path from 'node:path';
import {fileURLToPath} from 'node:url';
export const root=process.env.PROJECT_ROOT || fileURLToPath(new URL('../../../',import.meta.url));
export const config={
  root, labs:path.join(root,'labs'),
  databaseUrl:process.env.DATABASE_URL || 'postgres://incident:incident@127.0.0.1:55432/incident',
  redisUrl:process.env.REDIS_URL || 'redis://127.0.0.1:56379',
  port:Number(process.env.PORT || 4310),host:process.env.HOST || '127.0.0.1',
  runtimeImage:'incident-lab-runtime:local',
  goRuntimeImage:'incident-lab-go:local',controllerImage:'incident-lab-controller:local',
  pythonRuntimeImage:'incident-lab-python:local',
  kindNodeImage:process.env.KIND_NODE_IMAGE || 'kindest/node:v1.34.11@sha256:44e222ee2132dab25ff87301682f89eb82c7880ea3a1bf543bfe9708fd08d67d',
  aiKey:process.env.OPENAI_API_KEY || '',aiModel:process.env.OPENAI_MODEL || 'gpt-4.1-mini',
  aiBase:process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
 previewPort:Number(process.env.PREVIEW_PORT || 4311),
};
