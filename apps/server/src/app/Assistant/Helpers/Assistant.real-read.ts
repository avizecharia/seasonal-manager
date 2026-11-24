import {DataSource} from 'typeorm';
import {RealActionScopePolicy,realActionOwner} from '../Actions/AssistantAction.real-policy';
import {AssistantAnswer,AssistantCallContext,AssistantEngine,AssistantHistoryItem,AssistantRefusal} from './Assistant.engine';
import {allowedSeasons,AssistantSeason} from './Assistant.season';
import {requestState,requestStateMarker,resolveRequest} from './Assistant.request';
import {FETCH_FAILED_TEXT,renderInventory,renderSummary,summaryFields} from './Assistant.compose';
import {InventoryFetcher,SeasonSummaryFetcher,pickSummary,prepareInventory} from './Assistant.tools';
import {MONTH_NAMES_HE,MonthlySalesFetcher,prepareMonthlySales,renderMonthlySalesGrouped,renderMonthlySalesMonth} from './Assistant.monthly';
import {CustomerDebtFetcher,prepareCustomerDebts,renderCustomerDebts} from './Assistant.debt';
import {LowStockFetcher,prepareLowStock,renderLowStock} from './Assistant.lowstock';
/** Local-only reads for a separately bound real account. No provider exists here.
 * History is used only for authenticated local continuity, never uploaded. */
export class RealAccountReadEngine implements AssistantEngine{
 constructor(private readonly ds:DataSource,private readonly fallback:AssistantEngine,private readonly summary:SeasonSummaryFetcher,private readonly inventory:InventoryFetcher,private readonly monthly:MonthlySalesFetcher,private readonly debts:CustomerDebtFetcher,private readonly lowStock:LowStockFetcher,private readonly env:()=>NodeJS.ProcessEnv=()=>process.env,private readonly now:()=>number=Date.now){}
 private selected(ctx?:AssistantCallContext){return ctx&&realActionOwner(this.env())===ctx.userId;}
 isEnabled(ctx?:AssistantCallContext){return this.selected(ctx)?this.env().ASSISTANT_REAL_READ_ENABLED==='1'&&(this.env().AUTH_SECRET?.length??0)>=32:this.fallback.isEnabled(ctx);}
 async available(ctx:AssistantCallContext){if(!this.selected(ctx))return this.fallback.available?this.fallback.available(ctx):this.fallback.isEnabled(ctx);try{if(!this.isEnabled(ctx))return false;await this.ds.transaction(async m=>{await m.query('SELECT pg_advisory_xact_lock(7311002,$1)',[ctx.userId]);return new RealActionScopePolicy(this.env,this.now).grant(m,ctx.userId,ctx.conversationId);});return true;}catch{return false;}}
 async replyLocal(history:AssistantHistoryItem[],ctx:AssistantCallContext){
  if(this.selected(ctx))return this.reply(history,ctx);
  if(!this.fallback.replyLocal)throw new AssistantRefusal('assistant_disabled','קריאת הנתונים המקומית אינה פעילה');
  return this.fallback.replyLocal(history,ctx);
 }
 async reply(history:AssistantHistoryItem[],ctx?:AssistantCallContext):Promise<string|AssistantAnswer>{
  if(!this.selected(ctx))return this.fallback.reply(history,ctx);
  if(!ctx||ctx.conversationId===undefined||!this.isEnabled(ctx))throw new AssistantRefusal('assistant_disabled','העוזר אינו פעיל בחשבון הזה');
  return this.ds.transaction(async m=>{
   await m.query('SELECT pg_advisory_xact_lock(7311002,$1)',[ctx.userId]);
   const policy=new RealActionScopePolicy(this.env,this.now),grant=await policy.grant(m,ctx.userId,ctx.conversationId),environment=JSON.stringify(this.env());
   const rows=await m.query('SELECT id,name,"categoryId",year,"startDate","endDate" FROM season WHERE "userId"=$1 ORDER BY id',[ctx.userId]);
   const catalog:AssistantSeason[]=allowedSeasons(rows.map((r:any)=>({...r,startDate:Number(r.startDate),endDate:Number(r.endDate)})),rows.map((r:any)=>r.id));
   const latest=history[history.length-1];if(!latest||latest.role!=='user'||latest.content.length>800)throw new AssistantRefusal('assistant_too_long','ההודעה ארוכה מדי');
   const stateAuth={secret:this.env().AUTH_SECRET!,owner:ctx.userId,since:Number(grant.accepted_at)};
   const state=requestState(history,catalog,stateAuth),result=resolveRequest(latest.content,catalog,ctx.currentSeasonId,state,this.now());
   if(result.kind!=='data')return {text:result.text.replace(/עונת בדיקה/g,'עונה').replace(/בניסוי הזה/g,'בחשבון הזה'),providerText:requestStateMarker(result.state,stateAuth)};
   const {frame}=result,row=catalog.find(s=>s.id===frame.seasonId);if(!row)throw new AssistantRefusal('assistant_disabled','העונה אינה זמינה');
   const stillAllowed=async()=>{if(environment!==JSON.stringify(this.env())||!this.isEnabled(ctx))return false;const after=await policy.grant(m,ctx.userId,ctx.conversationId);return JSON.stringify(after)===JSON.stringify(grant);};
    let rendered: string;
    try {
      const label = row.name;
      if (frame.operation === 'inventory') {
        const rows = await this.inventory(ctx.userId, frame.seasonId);
        if (!rows) throw new Error('unavailable');
        rendered = renderInventory(prepareInventory(rows), undefined, label);
      } else if (frame.operation === 'monthly_sales') {
        if (!this.monthly || frame.month?.y === -1) throw new Error('unavailable');
        const rows = await this.monthly(ctx.userId, frame.seasonId, frame.month ? { m: frame.month.m, y: frame.month.y } : null);
        if (!rows) throw new Error('unavailable');
        const view = prepareMonthlySales(rows);
        rendered = frame.month
          ? renderMonthlySalesMonth(view, `${MONTH_NAMES_HE[frame.month.m - 1]} ${frame.month.y}`, label)
          : renderMonthlySalesGrouped(view, label);
      } else if (frame.operation === 'low_stock') {
        if (!this.lowStock) throw new Error('unavailable');
        const rows = await this.lowStock(ctx.userId, frame.seasonId);
        if (!rows) throw new Error('unavailable');
        rendered = renderLowStock(prepareLowStock(rows), label);
      } else if (frame.operation === 'customer_debt') {
        if (!this.debts) throw new Error('unavailable');
        const rows = await this.debts(ctx.userId);
        if (!rows) throw new Error('unavailable');
        rendered = renderCustomerDebts(prepareCustomerDebts(rows), 'כל העונות');
      } else {
        const values = await this.summary(ctx.userId, frame.seasonId);
        if (!values) throw new Error('unavailable');
        rendered = renderSummary(pickSummary(values), summaryFields(['summary.all']), label);
      }
    } catch {
      return { text: FETCH_FAILED_TEXT, providerText: requestStateMarker({ ...state, pending: { operation: frame.operation, awaitingSeason: false } }, stateAuth) };
    }
    if (!(await stillAllowed())) throw new AssistantRefusal('assistant_disabled', 'העוזר עדיין לא מחובר');
    // Debt has no season of its own; its header uses the all-seasons scope.
    const text = frame.operation === 'customer_debt' ? rendered : `עונה: ${row.name}\n\n${rendered}`;
    return { text, providerText: requestStateMarker({ version: 1, success: frame, pending: null }, stateAuth) };
  });
 }
}
