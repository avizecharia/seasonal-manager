import {BusinessActionCandidateResolver} from './AssistantAction.business-resolver';
import {AssistantActionResolver} from './AssistantAction.resolver';
import {resolveActionCandidates} from './AssistantAction.candidate';
import {parseMechanicalActionModelCandidates} from './AssistantAction.mechanical-wire';
import {SeasonEntity,CustomerEntity,SupplierEntity,ProductEntity,SaleEntity,PurchaseEntity,BoxEntity,PaymentEntity} from '../../entities/entities';
/**
 * Offline party-resolution regression table for the user-approved conservative clarification (rule 1 value must equal its evidence,
 * glued Hebrew letter before a party name asks instead of resolving) and the narrow vav-name clause fix. Hand-made wires, NOT model outputs.
 * Each row pins the observed outcome of the adopted resolver: 'ACTION' proposes, 'REJECT' means the existing server clarification and no action.
 * Fixture artifact: owned name "לקוח דמה" literally starts with the role word לקוח, so מלקוח דמה (glued) is ambiguous by design and clarifies;
 * the quoted מ"לקוח דמה" form resolves.
 */
const TABLE:any[]=[[SeasonEntity,'seasons'],[CustomerEntity,'customers'],[SupplierEntity,'suppliers'],[ProductEntity,'products'],[SaleEntity,'sales'],[PurchaseEntity,'purchases'],[BoxEntity,'boxes'],[PaymentEntity,'payments']];
const seasons=[{id:1,userId:11,name:'ארבעת המינים 2026',categoryId:7}];
const C=(id:number,n:string,x:any={})=>({id,userId:11,name:n,archivedAt:null,...x}),S=C;
const tail=' של 50 שקלים במזומן בתאריך 2026-11-21';
const w=(kind:string,party:any,v:string,e:string)=>({a:[{k:kind,f:[{p:kind==='payment.customer'?'customer':'supplier',v,e},{p:'amount',v:50,e:'50 שקלים'},{p:'method',v:'cash',e:'במזומן'},{p:'paidAt',v:'2026-11-21',e:'2026-11-21'}]}],c:'ok'});
const cust='payment.customer',sup='payment.supplier';
// [name, text, customers, suppliers, kind, value, evidence, observed outcome]
const cases:any[]=[
 // [name, text, customers, suppliers, kind, v, e, expectAction]
 ['explicit role: מלקוח דנה כהן, v=e=דנה כהן',"רשום תשלום מלקוח דנה כהן"+tail,[C(1,'דנה כהן')],[],cust,'דנה כהן','דנה כהן','ACTION'],
 ['quoted: מ"דנה כהן"','רשום תשלום מ"דנה כהן"'+tail,[C(1,'דנה כהן')],[],cust,'דנה כהן','דנה כהן','ACTION'],
 ['exact name starting מ: מיכל כהן שילמה (subject form)','מיכל כהן שילם 50 שקלים במזומן בתאריך 2026-11-21',[C(1,'מיכל כהן')],[],cust,'מיכל כהן','מיכל כהן','ACTION'],
 ['from exact מ-name via role: מלקוח מיכל כהן',"רשום תשלום מלקוח מיכל כהן"+tail,[C(1,'מיכל כהן')],[],cust,'מיכל כהן','מיכל כהן','ACTION'],
 ['model keeps prefix (A5 observed): מדנה כהן',"רשום תשלום מדנה כהן"+tail,[C(1,'דנה כהן')],[],cust,'מדנה כהן','מדנה כהן','REJECT'],
 ['STRIPPED value, prefix kept in evidence: v=דנה כהן e=מדנה כהן',"רשום תשלום מדנה כהן"+tail,[C(1,'דנה כהן')],[],cust,'דנה כהן','מדנה כהן','REJECT'],
 ['COLLISION stripped: v=ירון כהן e=מירון כהן, owned only ירון',"רשום תשלום מירון כהן"+tail,[C(1,'ירון כהן')],[],cust,'ירון כהן','מירון כהן','REJECT'],
 ['COLLISION stripped, evidence exact word only: v=ירון כהן e=ירון כהן text מירון כהן',"רשום תשלום מירון כהן"+tail,[C(1,'ירון כהן')],[],cust,'ירון כהן','ירון כהן','REJECT'],
 ['collision resolved by exact owned both: owned ירון + מירון, v=e=מירון כהן',"רשום תשלום מירון כהן"+tail,[C(1,'ירון כהן'),C(2,'מירון כהן')],[],cust,'מירון כהן','מירון כהן','ACTION'],
 ['two owned same name -> ambiguous',"רשום תשלום מלקוח דנה כהן"+tail,[C(1,'דנה כהן'),C(2,'דנה  כהן')],[],cust,'דנה כהן','דנה כהן','REJECT'],
 ['wrong role: supplier payment but name only a customer: לספק דנה כהן',"רשום תשלום לספק דנה כהן"+tail,[C(1,'דנה כהן')],[],sup,'דנה כהן','דנה כהן','REJECT'],
 ['supplier exact: לספק מטעי הגליל',"רשום תשלום לספק מטעי הגליל"+tail,[],[S(1,'מטעי הגליל')],sup,'מטעי הגליל','מטעי הגליל','ACTION'],
 ['supplier ל-name: לספק לאה כהן',"רשום תשלום לספק לאה כהן"+tail,[],[S(1,'לאה כהן')],sup,'לאה כהן','לאה כהן','ACTION'],
 ['same name both roles, role word present: מלקוח דנה כהן',"רשום תשלום מלקוח דנה כהן"+tail,[C(1,'דנה כהן')],[S(1,'דנה כהן')],cust,'דנה כהן','דנה כהן','ACTION'],
 ['same name both roles, no role word: מדנה כהן? (v=e=דנה כהן from bare text)',"רשום תשלום דנה כהן"+tail,[C(1,'דנה כהן')],[S(1,'דנה כהן')],cust,'דנה כהן','דנה כהן','REJECT'],
 ['opposite direction: לדנה כהן as customer payment',"רשום תשלום לדנה כהן"+tail,[C(1,'דנה כהן')],[],cust,'דנה כהן','דנה כהן','REJECT'],
 ['cross-business: owner 18 customer only',"רשום תשלום מלקוח דנה כהן"+tail,[C(1,'דנה כהן',{userId:18})],[],cust,'דנה כהן','דנה כהן','REJECT'],

 // ---- adversarial expansion (occurrence selection, boundaries, Unicode, other glued letters, legitimate names)
 ['multi: explicit mention + plain second mention (both unglued)',"רשום תשלום מלקוח דנה כהן"+tail+" וגם הערה דנה כהן",[C(1,'דנה כהן')],[],cust,'דנה כהן','דנה כהן','REJECT'],
 ['multi: explicit mention + glued ambiguous mention elsewhere',"רשום תשלום מלקוח דנה כהן"+tail+" וגם מדנה כהן",[C(1,'דנה כהן')],[],cust,'דנה כהן','דנה כהן','REJECT'],
 ['multi: glued first, explicit second',"רשום מדנה כהן תשלום מלקוח דנה כהן"+tail.replace(' של',' של'),[C(1,'דנה כהן')],[],cust,'דנה כהן','דנה כהן','REJECT'],
 ['quoted explicit + glued ו elsewhere: ו+דנה',"רשום תשלום מ\"דנה כהן\""+tail+" ודנה כהן",[C(1,'דנה כהן')],[],cust,'דנה כהן','דנה כהן','REJECT'],
 ['partial-token evidence: owned כהן, text מלקוח דנה כהן, v=e=כהן',"רשום תשלום מלקוח דנה כהן"+tail,[C(1,'כהן')],[],cust,'כהן','כהן','REJECT'],
 ['partial-token evidence: owned דנה, text מלקוח דנה כהן, v=e=דנה',"רשום תשלום מלקוח דנה כהן"+tail,[C(1,'דנה')],[],cust,'דנה','דנה','REJECT'],
 ['longer word: owned דנה כהן, text מלקוח דנה כהנים',"רשום תשלום מלקוח דנה כהנים"+tail,[C(1,'דנה כהן')],[],cust,'דנה כהן','דנה כהן','REJECT'],
 ['glued ב: בדנה כהן',"רשום תשלום בדנה כהן"+tail,[C(1,'דנה כהן')],[],cust,'דנה כהן','דנה כהן','REJECT'],
 ['glued ה: הדנה כהן',"רשום תשלום הדנה כהן"+tail,[C(1,'דנה כהן')],[],cust,'דנה כהן','דנה כהן','REJECT'],
 ['glued ש: שדנה כהן',"רשום תשלום שדנה כהן"+tail,[C(1,'דנה כהן')],[],cust,'דנה כהן','דנה כהן','REJECT'],
 ['glued כ: כדנה כהן',"רשום תשלום כדנה כהן"+tail,[C(1,'דנה כהן')],[],cust,'דנה כהן','דנה כהן','REJECT'],
 ['glued ו+מ: ומדנה כהן (2 letters)',"רשום תשלום ומדנה כהן"+tail,[C(1,'דנה כהן')],[],cust,'דנה כהן','דנה כהן','REJECT'],
 ['glued two letters, evidence is rest: ולדנה כהן supplier-type',"רשום תשלום ולדנה כהן"+tail,[C(1,'דנה כהן')],[],cust,'דנה כהן','דנה כהן','REJECT'],
 ['legit exact owned names with initial letters + role word: מלקוח בני כהן',"רשום תשלום מלקוח בני כהן"+tail,[C(1,'בני כהן')],[],cust,'בני כהן','בני כהן','ACTION'],
 ['legit: מלקוח הדר כהן',"רשום תשלום מלקוח הדר כהן"+tail,[C(1,'הדר כהן')],[],cust,'הדר כהן','הדר כהן','ACTION'],
 ['legit: מלקוח שרה לוי',"רשום תשלום מלקוח שרה לוי"+tail,[C(1,'שרה לוי')],[],cust,'שרה לוי','שרה לוי','ACTION'],
 ['legit: מלקוח ורד כהן',"רשום תשלום מלקוח ורד כהן"+tail,[C(1,'ורד כהן')],[],cust,'ורד כהן','ורד כהן','ACTION'],
 ['legit: מלקוח כרמית לוי',"רשום תשלום מלקוח כרמית לוי"+tail,[C(1,'כרמית לוי')],[],cust,'כרמית לוי','כרמית לוי','ACTION'],
 ['legit exact owned מדנה כהן (name itself begins with מ), unglued exact',"רשום תשלום מלקוח מדנה כהן"+tail,[C(1,'מדנה כהן')],[],cust,'מדנה כהן','מדנה כהן','ACTION'],
 ['legit exact owned name bare at clause start: ורד כהן שילמה',"ורד כהן שילם 50 שקלים במזומן בתאריך 2026-11-21",[C(1,'ורד כהן')],[],cust,'ורד כהן','ורד כהן','ACTION'],
 ['maqaf name: מלקוח אבי בן־דוד',"רשום תשלום מלקוח אבי בן־דוד"+tail,[C(1,'אבי בן־דוד')],[],cust,'אבי בן־דוד','אבי בן־דוד','ACTION'],
 ["geresh name: מלקוח ג'ורג' כהן","רשום תשלום מלקוח ג'ורג' כהן"+tail,[C(1,"ג'ורג' כהן")],[],cust,"ג'ורג' כהן","ג'ורג' כהן",'ACTION'],
 ['gershayim quoted: מ״דנה כהן״',"רשום תשלום מ״דנה כהן״"+tail,[C(1,'דנה כהן')],[],cust,'דנה כהן','דנה כהן','ACTION'],
 ['NFD/niqqud evidence vs plain owned name',"רשום תשלום מלקוח דָנָה כהן"+tail,[C(1,'דנה כהן')],[],cust,'דָנָה כהן','דָנָה כהן','REJECT'],
 ['RLM glued before name',"רשום תשלום מלקוח \u200fדנה כהן"+tail,[C(1,'דנה כהן')],[],cust,'דנה כהן','דנה כהן','REJECT'],
 ['double space inside name (norm equal)',"רשום תשלום מלקוח דנה  כהן"+tail,[C(1,'דנה כהן')],[],cust,'דנה  כהן','דנה  כהן','ACTION'],
 ['NBSP before name after role word',"רשום תשלום מלקוח\u00a0דנה כהן"+tail,[C(1,'דנה כהן')],[],cust,'דנה כהן','דנה כהן','ACTION'],
 ['two customers; explicit pick of second: מלקוח רות לוי (owned דנה כהן, רות לוי)',"רשום תשלום מלקוח רות לוי"+tail,[C(1,'דנה כהן'),C(2,'רות לוי')],[],cust,'רות לוי','רות לוי','ACTION'],
 ['other party glued elsewhere, party explicit: מלקוח דנה כהן ומרות לוי',"רשום תשלום מלקוח דנה כהן ומרות לוי"+tail,[C(1,'דנה כהן'),C(2,'רות לוי')],[],cust,'דנה כהן','דנה כהן','REJECT'],
 ['value differs from evidence by role word: v=לקוח דנה כהן e=לקוח דנה כהן (owned דנה כהן)',"רשום תשלום מלקוח דנה כהן"+tail,[C(1,'דנה כהן')],[],cust,'לקוח דנה כהן','לקוח דנה כהן','REJECT'],
 ['value differs by case/space only (norm equal): v=דנה  כהן e=דנה כהן',"רשום תשלום מלקוח דנה כהן"+tail,[C(1,'דנה כהן')],[],cust,'דנה  כהן','דנה כהן','REJECT'],

 ['quote-glued ב: ב"דנה כהן" (non-direction letter)','רשום תשלום ב"דנה כהן"'+tail,[C(1,'דנה כהן')],[],cust,'דנה כהן','דנה כהן','ACTION'],
 ['quote-glued ה: ה"דנה כהן"','רשום תשלום ה"דנה כהן"'+tail,[C(1,'דנה כהן')],[],cust,'דנה כהן','דנה כהן','REJECT'],
 ['quote-glued ו: ו"דנה כהן"','רשום תשלום ו"דנה כהן"'+tail,[C(1,'דנה כהן')],[],cust,'דנה כהן','דנה כהן','REJECT'],
 ['quote-glued ל on customer payment: ל"דנה כהן"','רשום תשלום ל"דנה כהן"'+tail,[C(1,'דנה כהן')],[],cust,'דנה כהן','דנה כהן','REJECT'],
 ['NEW vav name + second action: מלקוח ורד כהן ... ושלח תזכורת',"רשום תשלום מלקוח ורד כהן"+tail+" ושלח תזכורת",[C(1,'ורד כהן')],[],cust,'ורד כהן','ורד כהן','REJECT'],
 ['NEW vav name + וגם second clause',"רשום תשלום מלקוח ורד כהן"+tail+" וגם מחק לקוח",[C(1,'ורד כהן')],[],cust,'ורד כהן','ורד כהן','REJECT'],
 ['NEW name not owned: מירון כהן v=e=מירון כהן, owned דנה',"רשום תשלום מירון כהן"+tail,[C(1,'דנה כהן')],[],cust,'מירון כהן','מירון כהן','REJECT'],
 ['NEW supplier glued ל natural: שלם לאבי לוי (owned אבי לוי)',"רשום תשלום לאבי לוי"+tail,[],[S(1,'אבי לוי')],sup,'אבי לוי','אבי לוי','REJECT'],
 ['NEW roleword-starting owned name, glued: owned לקוח דמה, text מלקוח דמה v=e=לקוח דמה',"רשום תשלום מלקוח דמה"+tail,[C(1,'לקוח דמה')],[],cust,'לקוח דמה','לקוח דמה','REJECT'],
 ['NEW roleword-starting owned name, quoted: מ"לקוח דמה"','רשום תשלום מ"לקוח דמה"'+tail,[C(1,'לקוח דמה')],[],cust,'לקוח דמה','לקוח דמה','ACTION'],
 ['NEW both owned דמה and לקוח דמה, text מלקוח דמה, v=e=דמה (explicit-role reading chosen by model)',"רשום תשלום מלקוח דמה"+tail,[C(1,'דמה'),C(2,'לקוח דמה')],[],cust,'דמה','דמה','REJECT'],
 ['NEW both owned, v=e=לקוח דמה',"רשום תשלום מלקוח דמה"+tail,[C(1,'דמה'),C(2,'לקוח דמה')],[],cust,'לקוח דמה','לקוח דמה','REJECT'],
 ['VAV-ADV evidence is conjunction+command, owned דנה (not owned)',"רשום תשלום מלקוח דנה כהן"+tail+" ושלח תזכורת",[C(1,'דנה כהן')],[],cust,'ושלח תזכורת','ושלח תזכורת','REJECT'],
 ['VAV-ADV evidence is conjunction+command AND that string is owned (hijack attempt)',"רשום תשלום מלקוח דנה כהן"+tail+" ושלח תזכורת",[C(1,'דנה כהן'),C(2,'ושלח תזכורת')],[],cust,'ושלח תזכורת','ושלח תזכורת','REJECT'],
 ['VAV-ADV evidence overlaps real party: owned ורד, text מלקוח ורד כהן',"רשום תשלום מלקוח ורד כהן"+tail,[C(1,'ורד')],[],cust,'ורד','ורד','REJECT'],
 ['VAV-ADV evidence spans into tail: ורד כהן של 50',"רשום תשלום מלקוח ורד כהן"+tail,[C(1,'ורד כהן של 50')],[],cust,'ורד כהן של 50','ורד כהן של 50','REJECT'],
 ['VAV-ADV owned name literally contains conjunction+command: ורד כהן ושלח',"רשום תשלום מלקוח ורד כהן ושלח"+tail,[C(1,'ורד כהן ושלח')],[],cust,'ורד כהן ושלח','ורד כהן ושלח','REJECT'],
 ['VAV-ADV command evidence mid-text, real party first: מלקוח דנה כהן ושלח + owned דנה',"רשום תשלום מלקוח דנה כהן ושלח"+tail,[C(1,'דנה כהן')],[],cust,'דנה כהן','דנה כהן','REJECT'],
];
describe('party clarification and vav clause regression table (offline)',()=>{
 it.each(cases.map((c:any,i:number)=>[i,c[0],c]))('case %i %s',async(_i:any,_n:any,c:any)=>{
  const [,text,cs,ss,kind,v,e,expected]=c;const seed:any={seasons,customers:cs,suppliers:ss};
  const mgr:any={find:async(en:any,o:any)=>{for(const[ent,k]of TABLE)if(en===ent)return(seed[k]??[]).filter((r:any)=>r.userId===o.where.userId);throw new Error('unplanned_read');}};
  const reads:any={listCustomers:async(o:number)=>seed.customers.filter((r:any)=>r.userId===o),listSuppliers:async(o:number)=>seed.suppliers.filter((r:any)=>r.userId===o),listProducts:async()=>[],listSeasons:async()=>seasons};
  const env=parseMechanicalActionModelCandidates(w(kind,null,v,e) as any);expect(env).toBeTruthy();
  const b=new BusinessActionCandidateResolver(mgr,()=>undefined);const r=new AssistantActionResolver(reads,b.registry(text));
  const res=await resolveActionCandidates(env as any,text,(cc:any,s:string)=>r.resolve(cc,s,{currentSeasonId:1,ownerId:11,conversationId:1,previousActions:[]}),()=>undefined);
  expect(res.actions?'ACTION':'REJECT').toBe(expected);if(!res.actions)expect(res.clarification).toBeDefined();
 });
});
