// WebSocket messages can arrive before Docker finishes opening the shell.
export class TerminalInbox {
 private pending:string[]=[];
 private bytes=0;
 private receiver:((message:string)=>void)|undefined;
 private closed=false;
 push(message:string){
  if(this.closed)return;
  if(this.receiver){this.receiver(message);return;}
  this.bytes+=Buffer.byteLength(message);
  if(this.bytes>65536)throw new Error('Terminal startup input exceeded 64 KiB');
  this.pending.push(message);
 }
 attach(receiver:(message:string)=>void){
  if(this.closed)return;
  this.receiver=receiver;
  for(const message of this.pending)receiver(message);
  this.pending=[];this.bytes=0;
 }
 close(){this.closed=true;this.pending=[];this.bytes=0;this.receiver=undefined;}
}
