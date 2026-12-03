import {config} from './config.js';
export function permittedHost(host:unknown):boolean {
 if(typeof host!=='string')return false;
 const parts=/^(localhost|127\.0\.0\.1|\[::1\]):(\d+)$/.exec(host);
 return Boolean(parts && [config.port,5173].includes(Number(parts[2])));
}
export function permittedOrigin(origin:unknown,host:string|undefined,protocol:string):boolean {
 return permittedHost(host) && origin===`${protocol}://${host}`;
}
export function safeWorkspacePath(value:string):string {
 if(!value || value.startsWith('/') || value.includes('\\') || value.includes('\0') || value.split('/').some(part=>!part || ['..','.','node_modules','.git'].includes(part)))throw Object.assign(new Error('Invalid editable workspace path'),{statusCode:400});
 return value;
}
