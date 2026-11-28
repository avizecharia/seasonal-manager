/** Payment-only source binding of a model-shortened party value.
 *
 * Applies only when the exact lookup of the model's value failed. The party is taken from the owner's
 * own list, and only when the user's bound text contains exactly ONE owned full name as a whole-token
 * literal. The model's value and evidence must each be a whole-token sub-span of that name (it may
 * shorten the name, never change it). Nothing is matched by prefix, similarity or longest-name choice:
 * two owned names present in the text, or none, is a refusal. The caller keeps every direction, glued
 * preposition, same-name and refund guard on the matched occurrence. */
const SEP=/[\s,.;:!?()"'\u05f3\u05f4]/u,HEB=/^[\u05d0-\u05ea]$/u;
const tokens=(s:string)=>s.normalize('NFC').trim().split(/\s+/u).filter(Boolean);
/** Comparison form: NFC, collapsed whitespace, lower case. Used only to COUNT candidates, so a case or spacing twin of an owned name is a second hit, never a silent pick. */
const key=(s:string)=>tokens(s).join(' ').toLowerCase();
/** True when `sub` is a contiguous run of whole tokens of `full` (and not empty). */
export function isTokenSubspan(sub:string,full:string):boolean{
  const a=tokens(sub),b=tokens(full);if(!a.length||a.length>b.length)return false;
  for(let i=0;i+a.length<=b.length;i++)if(a.every((t,j)=>t===b[i+j]))return true;
  return false;}
/** Whole-token occurrence of the full owned name (counted case-insensitively and with collapsed whitespace; the caller's exact-case occurrence guard still decides); one glued Hebrew prefix letter still counts as an occurrence (a later guard refuses it). */
export function nameOccursInText(text:string,name:string):boolean{
  const t=key(text),n=key(name);if(!n)return false;
  for(let at=t.indexOf(n);at>=0;at=t.indexOf(n,at+1)){
    const end=at+n.length;if(end<t.length&&!SEP.test(t[end]))continue;
    if(at>0&&!SEP.test(t[at-1])&&!(HEB.test(t[at-1])&&(at===1||SEP.test(t[at-2]))))continue;
    return true;}
  return false;}
export function sourceBoundParty<T extends {id:number;name:string}>(text:string,owned:readonly T[],value:string|undefined,evidence:string|undefined):T|null{
  if(!value||!evidence)return null;
  const hits=owned.filter(r=>nameOccursInText(text,r.name));
  // Two owned records with the same comparison name are never told apart by the server.
  if(hits.length===1&&owned.filter(r=>key(r.name)===key(hits[0].name)).length!==1)return null;
  // Several owned names present (including a name that is a prefix of another): no longest-match choice.
  if(hits.length!==1)return null;
  const row=hits[0];
  if(!isTokenSubspan(value,row.name)||!isTokenSubspan(evidence,row.name))return null;
  return row;}

/** Closed, value-free reason why source binding did not bind. Derived only from counts and booleans, never from text. */
export type SourceBindWhy='value_missing'|'none_in_text'|'several_in_text'|'twin_records'|'value_not_subspan'|'evidence_not_subspan';
export function sourceBindWhy(text:string,owned:readonly {name:string}[],value:string|undefined,evidence:string|undefined):SourceBindWhy|null{
  if(!value||!evidence)return 'value_missing';
  const hits=owned.filter(r=>nameOccursInText(text,r.name));
  if(hits.length===0)return 'none_in_text';
  if(hits.length>1)return hits.every(h=>key(h.name)===key(hits[0].name))?'twin_records':'several_in_text';
  if(!isTokenSubspan(value,hits[0].name))return 'value_not_subspan';
  if(!isTokenSubspan(evidence,hits[0].name))return 'evidence_not_subspan';
  return null;}
