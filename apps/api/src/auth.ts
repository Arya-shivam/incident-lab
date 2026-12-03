import {createHash,randomBytes,scrypt,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import type {FastifyRequest} from 'fastify';
import {z} from 'zod';
import {db} from './db.js';

const derive=promisify(scrypt);
const cookie='incident_lab_session';
const lifetimeSeconds=7*24*60*60;
export const emailSchema=z.string().trim().toLowerCase().email().max(254);
export type LearnerSession={email:string;userId:string;tokenHash:string;expiresAt:Date};

function digest(token:string){return createHash('sha256').update(token).digest('hex');}
function tokenHash(request:FastifyRequest){
 const value=request.headers.cookie?.match(/(?:^|;\s*)incident_lab_session=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
 return value?digest(value):null;
}
export function sessionCookie(value:string,secure:boolean){
 return `${cookie}=${value}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${value?lifetimeSeconds:0}${secure?'; Secure':''}`;
}
export async function passwordHash(password:string){
 const salt=randomBytes(16).toString('hex');
 return `${salt}:${(await derive(password,salt,64) as Buffer).toString('hex')}`;
}
export async function authenticate(email:string,password:string){
 const user=(await db.query<{id:string;password_hash:string}>('SELECT id,password_hash FROM users WHERE email=$1',[email])).rows[0];
 const [salt,hash]=user?.password_hash.split(':') ?? ['00000000000000000000000000000000','00'.repeat(64)];
 const actual=await derive(password,salt,64) as Buffer;
 if(!timingSafeEqual(actual,Buffer.from(hash,'hex')) || !user)return null;
 return user.id;
}
export async function createSession(userId:string){
 const value=randomBytes(32).toString('base64url');
 await db.query('DELETE FROM auth_sessions WHERE expires_at<=now()');
 await db.query("INSERT INTO auth_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+$3::int*interval '1 second')",[digest(value),userId,lifetimeSeconds]);
 return value;
}
export async function readSession(request:FastifyRequest):Promise<LearnerSession|null>{
 const hash=tokenHash(request);
 if(!hash)return null;
 const session=(await db.query<{email:string;user_id:string;expires_at:Date}>(`SELECT u.email,s.user_id,s.expires_at
  FROM auth_sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now()`,[hash])).rows[0];
 return session?{email:session.email,userId:session.user_id,tokenHash:hash,expiresAt:session.expires_at}:null;
}
export async function revokeSession(request:FastifyRequest){
 const hash=tokenHash(request);
 if(hash)await db.query('DELETE FROM auth_sessions WHERE token_hash=$1',[hash]);
 return hash;
}
