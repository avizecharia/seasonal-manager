import {localReadTurn} from './AssistantAction.local-read-route';
import {READ_REQUEST_FORMS,resolveRequest} from '../Helpers/Assistant.request';
describe('provider-free read dispatch boundary',()=>{
 it.each(['תציג מלאי','תן סיכום','תציג מלאי של עונת דמה ; צור לקוח בשם אסור','צור לקוח בשם אסור ; תן סיכום'])('routes full read or mixed text locally, never subset: %s',text=>expect(localReadTurn(text)).toBe(true));
 it.each(['צור לקוח בשם "תן סיכום"','מכרתי ללקוח דמה במקום 1 קרטון','הוסף ספק בשם דמה','לולב'])('does not hijack mutation/data: %s',text=>expect(localReadTurn(text)).toBe(false));
 it('routes every authoritative resolver prefix and existing continuation locally',()=>{for(const [prefix] of READ_REQUEST_FORMS){expect(localReadTurn(prefix)).toBe(true);expect(localReadTurn('ו'+prefix+' של עונת דמה')).toBe(true);expect(localReadTurn('צור לקוח בשם אסור ; '+prefix)).toBe(true);}for(const text of ['מה החובות','מוצרים במלאי נמוך','ומה בעונה הקודמת','ובעונה האחרת'])expect(localReadTurn(text)).toBe(true);});
 it('requires server read continuity before season-only routing',()=>{expect(localReadTurn('עונת דמה',null,['עונת דמה'])).toBe(false);expect(localReadTurn('עונת דמה','[request-state:marker]',['עונת דמה'])).toBe(true);expect(localReadTurn('צור לקוח בשם דמה','[request-state:marker]')).toBe(false);});
 it('accepts complete season answer only while awaiting one and never consumes mixed suffix',()=>{
 const catalog:any=[{id:1,name:'עונת דמה',year:2026,categoryId:9}];const state:any={version:1,success:null,pending:{operation:'inventory',awaitingSeason:true}};
 expect(resolveRequest('עונת דמה',catalog,1,state).kind).toBe('data');expect(resolveRequest('עונת דמה ; צור לקוח',catalog,1,state).kind).toBe('stop');expect(resolveRequest('עונת דמה',catalog,1,{version:1,success:null,pending:null}).kind).toBe('stop');
 });
});
