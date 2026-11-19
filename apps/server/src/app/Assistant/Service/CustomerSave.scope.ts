import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { currentUserId } from '../../Shared/Tenant/Tenant.helpers';
export const customerSaveExclusive=(env:NodeJS.ProcessEnv=process.env)=>
 ['ASSISTANT_CUSTOMER_INTERPRET_ENABLED','ASSISTANT_ENGINE_ENABLED','ASSISTANT_PROPOSAL_ENABLED','ASSISTANT_SAVE_ENABLED','ASSISTANT_INTERPRET_ENABLED'].every(k=>env[k]!=='1');
export type CustomerSaveMode='disabled'|'local_confirmation'|'managed_dev_confirmation';
@Injectable()
export class CustomerSaveScope {
  mode():CustomerSaveMode {
    const e=process.env;
    if(e['SITE_NAME']!=='seasonal-manager-dev'||e['ASSISTANT_CUSTOMER_ENV']!=='seasonal-manager-dev'||!customerSaveExclusive())return 'disabled';
    let local=false;try{local=['127.0.0.1','localhost','::1'].includes(new URL(e['DATABASE_URL']??'').hostname);}catch{}
    if(e['ASSISTANT_CUSTOMER_SAVE_LOCAL']==='1'&&e['ASSISTANT_CUSTOMER_SAVE_ENABLED']!=='1'&&local)return 'local_confirmation';
    if(e['ASSISTANT_CUSTOMER_SAVE_ENABLED']==='1'&&e['ASSISTANT_CUSTOMER_SAVE_LOCAL']!=='1')return 'managed_dev_confirmation';
    return 'disabled';
  }
  async inspect(m:EntityManager,proposalFixture:string,lock=false,afterSave=false) {
    const mode=this.mode(),owner=currentUserId();
    if(mode==='disabled')return {available:false,mode};
    if(mode==='local_confirmation')return {available:true,mode};
    const e=process.env;
    const [row]=await m.query(`SELECT f.*,u.email FROM assistant_customer_save_fixture f JOIN app_user u ON u.id=f.owner WHERE f.id=$1 AND f.owner=$2${lock?' FOR UPDATE OF f':''}`, [e['ASSISTANT_CUSTOMER_SAVE_FIXTURE']||null,owner]);
    const since=Number(e['ASSISTANT_CUSTOMER_SAVE_SINCE']),until=Number(e['ASSISTANT_CUSTOMER_SAVE_UNTIL']),max=Number(e['ASSISTANT_CUSTOMER_SAVE_MAX_SAVES']),now=Date.now();
    if(!row||owner===11||Number(e['ASSISTANT_CUSTOMER_SAVE_OWNER'])!==owner||row.proposal_fixture!==proposalFixture||row.environment!=='seasonal-manager-dev'||row.expected_email!==row.email||!row.enabled||![since,until,max].every(Number.isSafeInteger)||since!==Number(row.since_ms)||until!==Number(row.until_ms)||max!==row.max_saves||max<1||max>3||until<=since||until-since>1200000||now<since||now>=until)return {available:false,mode:'disabled' as const};
    const bases:{id:number;name:string;archived:boolean}[]=await m.query(`SELECT c.id,c.name,(c."archivedAt" IS NOT NULL) AS archived FROM customer c WHERE c."userId"=$1 AND c.id IN (SELECT (b->>'id')::int FROM assistant_customer_fixture f CROSS JOIN LATERAL jsonb_array_elements(f.binding) b WHERE f.id=$2 AND f.owner=$1) ORDER BY c.id${lock?' FOR SHARE OF c':''}`,[owner,proposalFixture]);
    const [f]=await m.query('SELECT binding FROM assistant_customer_fixture WHERE id=$1 AND owner=$2',[proposalFixture,owner]);
    if(!f||!Array.isArray(f.binding)||bases.length!==f.binding.length||bases.some(c=>!f.binding.some((b:{id:number;name:string;archived:boolean})=>b.id===c.id&&b.name===c.name&&b.archived===c.archived)))return {available:false,mode:'disabled' as const};
    // Never classify arbitrary extra rows as test data: only pinned fixture or attributed save receipts.
    const [{extra}]=await m.query(`SELECT count(*)::int AS extra FROM customer c WHERE c."userId"=$1 AND c.id NOT IN (SELECT (b->>'id')::int FROM assistant_customer_fixture f CROSS JOIN LATERAL jsonb_array_elements(f.binding) b WHERE f.id=$2 AND f.owner=$1) AND c.id NOT IN (SELECT customer FROM assistant_customer_receipt WHERE owner=$1 AND fixture=$2)`,[owner,proposalFixture]);
    const [{n}]=await m.query('SELECT count(*)::int AS n FROM assistant_customer_receipt WHERE owner=$1 AND fixture=$2',[owner,proposalFixture]);
    return {available:extra===0&&(afterSave?n<=max:n<max),mode,fixture:row.id as string};
  }
  async required(m:EntityManager,fixture:string,afterSave=false) {
    const status=await this.inspect(m,fixture,true,afterSave);
    if(!status.available)throw new ServiceUnavailableException('customer_save_disabled_or_exhausted');
    return status;
  }
}
