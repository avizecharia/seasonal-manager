import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { createServer, request, Server } from 'http';
import { AddressInfo } from 'net';
import { AuthController } from '../Auth/Control/Auth.controll';
import { AuthService } from '../Auth/Service/Auth.servise';
import { runAsUser } from '../Shared/Tenant/Tenant.helpers';
describe('profile actual HTTP through Host-stripping proxy',()=>{
 let app:INestApplication,proxy:Server,url:string;
 const prior=process.env['SITE_NAME'];
 const update=jest.fn(async(id:number,name:string)=>({id,name,email:'fixture@test.local',role:'user',mustChangePassword:false}));
 beforeAll(async()=>{
  process.env['SITE_NAME']='seasonal-manager-dev';
  const mod=await Test.createTestingModule({controllers:[AuthController],providers:[{provide:AuthService,useValue:{isRemoteMode:async()=>false,updateProfile:update}}]}).compile();
  app=mod.createNestApplication();app.use((_q:never,_s:never,next:()=>void)=>runAsUser(31,next));await app.listen(0,'127.0.0.1');
  const target=(app.getHttpServer().address() as AddressInfo).port;
  proxy=createServer((incoming,outgoing)=>{const headers={...incoming.headers};delete headers.host;const f=request({host:'127.0.0.1',port:target,path:incoming.url,method:incoming.method,headers},r=>{outgoing.writeHead(r.statusCode!,r.headers);r.pipe(outgoing);});incoming.pipe(f);});
  await new Promise<void>(resolve=>proxy.listen(0,'127.0.0.1',resolve));url=`http://127.0.0.1:${(proxy.address() as AddressInfo).port}`;
 });
 afterAll(async()=>{await new Promise<void>(resolve=>proxy.close(()=>resolve()));await app.close();if(prior===undefined)delete process.env['SITE_NAME'];else process.env['SITE_NAME']=prior;});
 const post=(headers:Record<string,string>={})=>fetch(url+'/auth/profile',{method:'POST',headers:{'content-type':'application/json','x-profile-request':'1',origin:'https://seasonal-manager-dev.netlify.app',...headers},body:JSON.stringify({name:'פרופיל בדיקה'})});
 it('trusted fixed dev origin works with rewritten Host',async()=>{expect((await post()).status).toBe(200);expect(update).toHaveBeenCalledWith(31,'פרופיל בדיקה');});
 it('foreign/insecure/malformed origins and forwarded spoof never reach service',async()=>{const count=update.mock.calls.length;for(const origin of ['https://evil.invalid','http://seasonal-manager-dev.netlify.app','null','%%%'])expect((await post({origin,'x-forwarded-host':'seasonal-manager-dev.netlify.app','x-forwarded-proto':'https'})).status).toBe(403);expect(update).toHaveBeenCalledTimes(count);});
 it('requires custom proof even behind the correct proxy',async()=>{const count=update.mock.calls.length;expect((await post({'x-profile-request':'0'})).status).toBe(403);expect((await post({'content-type':'text/plain'})).status).toBe(403);expect(update).toHaveBeenCalledTimes(count);});
});
