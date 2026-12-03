import fs from 'node:fs/promises';
import path from 'node:path';
import {z} from 'zod';
import {languages,type CatalogCard,type Lab,type Language} from '@incident-lab/shared';
import type {LabDefinition} from '../../../packages/shared/src/lab-definition.js';
import {config} from './config.js';

const resource=z.object({title:z.string(),url:z.string().url().regex(/^https?:\/\//)});
const entrypoint=z.array(z.string()).max(20);
const schema=z.object({
 id:z.string().regex(/^[a-z0-9-]+$/),version:z.string(),title:z.string(),
 domain:z.enum(['Backend','Database','Caching','Frontend','DevOps']),
 runtime:z.enum(['node','go','python','kubernetes']),language:z.enum(languages),
 variants:z.array(z.object({language:z.enum(languages),runtime:z.enum(['node','go','python']),entrypoint}).strict()).nonempty().optional(),
 incident:z.object({alert:z.string().min(1),impact:z.string().min(1),severity:z.string().min(1).optional()}).strict().optional(),
 lesson:z.object({order:z.number().int().positive(),concepts:z.array(z.string()),resources:z.array(resource)}).optional(),
 resources:z.array(resource).optional(),
 difficulty:z.enum(['Guided','Intermediate','Advanced']),scenario:z.string(),summary:z.string(),
 duration:z.string(),stack:z.array(z.string()),brief:z.string(),objectives:z.array(z.string()),
 reproduction:z.array(z.string()),hints:z.array(z.string()),services:z.array(z.enum(['postgres','redis'])),
 entrypoint,port:z.number().int().min(0).max(65535),
 grader:z.literal('grade.mjs'),explanation:z.string(),gradeTimeoutSeconds:z.number().int().min(10).max(240).optional(),
 cluster:z.object({chart:z.string().regex(/^[a-z0-9-]+$/),release:z.string().regex(/^[a-z0-9-]+$/),namespace:z.string().regex(/^[a-z0-9-]+$/)}).optional(),
}).superRefine((lab,ctx)=>{
 if(lab.runtime==='kubernetes'&&!lab.cluster)ctx.addIssue({code:'custom',message:'Kubernetes labs require cluster configuration'});
 if(!lab.variants)return;
 if(lab.incident||lab.lesson||lab.runtime==='kubernetes')ctx.addIssue({code:'custom',path:['variants'],message:'Language alternatives are for standalone domain labs'});
 const seen=new Set<Language>([lab.language]);
 for(const variant of lab.variants){
  if(seen.has(variant.language))ctx.addIssue({code:'custom',path:['variants'],message:`Duplicate language: ${variant.language}`});
  seen.add(variant.language);
 }
});
type ResolvedLab=Omit<LabDefinition,'variants'> & {starterDirectory:string};
let definitions=new Map<string,{primary:ResolvedLab; alternatives:Map<Language,ResolvedLab>}>();
export async function loadLabs(){
 const dirs=await fs.readdir(config.labs,{withFileTypes:true});
 const loaded=new Map<string,{primary:ResolvedLab; alternatives:Map<Language,ResolvedLab>}>();
 for(const dir of dirs.filter(item=>item.isDirectory())){
  const manifest=path.join(config.labs,dir.name,'lab.json');
  let text:string;
  try{text=await fs.readFile(manifest,'utf8');}catch(error){if(error && typeof error==='object' && 'code' in error && error.code==='ENOENT')continue;throw error;}
  const lab=schema.parse(JSON.parse(text));
  if(lab.id!==dir.name)throw new Error(`Lab identifier does not match directory: ${dir.name}`);
  const {variants,...base}=lab;
  const root=path.dirname(manifest);
  const primary:ResolvedLab={...base,starterDirectory:path.join(root,'starter')};
  const alternatives=new Map<Language,ResolvedLab>();
  for(const variant of variants ?? []){
   alternatives.set(variant.language,{...base,...variant,starterDirectory:path.join(root,'variants',variant.language.toLowerCase(),'starter')});
  }
  loaded.set(lab.id,{primary,alternatives});
 }
 definitions=new Map([...loaded].sort(([a],[b])=>a.localeCompare(b)));
}
export function getLab(id:string,language?:Language|null):ResolvedLab{
 const definition=definitions.get(id);
 if(!definition)throw Object.assign(new Error('Lab not found'),{statusCode:404});
 if(language==null || language===definition.primary.language)return definition.primary;
 const alternative=definition.alternatives.get(language);
 if(!alternative)throw Object.assign(new Error(`${language} is not offered for this lab.`),{statusCode:400});
 return alternative;
}
function catalogCard(lab:LabDefinition):CatalogCard{
 const {id,title,duration}=lab;
 if(lab.incident)return {kind:'incident',id,title,duration,...lab.incident};
 const {domain,runtime,language,stack,summary,difficulty,lesson}=lab;
 return {kind:'domain',id,title,duration,domain,runtime,language,stack,summary,difficulty,lesson};
}
export function publicLab(lab:LabDefinition):Lab{
 const {version,runtime,port,scenario,brief,objectives,reproduction,hints}=lab;
 return {...catalogCard(lab),version,runtime,port,scenario,brief,objectives,reproduction,hints};
}
export function catalog():CatalogCard[]{
 return [...definitions.values()].map(({primary,alternatives})=>{
  const card=catalogCard(primary);
  if(card.kind==='domain' && alternatives.size){
   card.variants=[primary,...alternatives.values()].map(({language,runtime})=>({language,runtime}));
  }
  return card;
 });
}
async function authorFiles(base:string):Promise<Record<string,string>>{
 const files:Record<string,string>={};
 async function walk(dir:string){
  for(const item of await fs.readdir(dir,{withFileTypes:true})){
   const full=path.join(dir,item.name);
   if(item.isDirectory())await walk(full);
   else if(item.isFile())files[path.relative(base,full).split(path.sep).join('/')]=(await fs.readFile(full)).toString('base64');
  }
 }
 await walk(base);return files;
}
export async function starterFiles(lab:ResolvedLab){return authorFiles(lab.starterDirectory);}
export async function gradingFiles(id:string){
 const lab=getLab(id),base=path.join(config.labs,lab.id);
 const files:Record<string,string>={'grade.mjs':(await fs.readFile(path.join(base,lab.grader))).toString('base64')};
 try{for(const [name,content]of Object.entries(await authorFiles(path.join(base,'private'))))files['private/'+name]=content;}
 catch(error){if(!(error && typeof error==='object' && 'code' in error && error.code==='ENOENT'))throw error;}
 return files;
}
