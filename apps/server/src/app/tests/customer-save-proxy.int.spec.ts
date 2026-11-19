import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { createServer, request, Server } from 'http';
import { AddressInfo } from 'net';
import { CustomerConfirmationController } from '../Assistant/Control/CustomerConfirmation.controller';
import { CustomerConfirmationService } from '../Assistant/Service/CustomerConfirmation.service';

describe('customer confirmation actual HTTP with Netlify Host-stripping forwarding',()=>{
  let app:INestApplication, proxy:Server, url:string;
  const prior={...process.env};
  const review=jest.fn(async()=>({confirmationId:'e643b44c-02ab-4f50-bedd-b394d72b3fc4',fingerprint:'a'.repeat(64),revision:1,expiresAt:Date.now()+60000,fields:{name:'לקוח דמה'}}));
  const commit=jest.fn(async()=>({customerId:1,name:'לקוח דמה'}));
  beforeAll(async()=>{
    Object.assign(process.env,{SITE_NAME:'seasonal-manager-dev',ASSISTANT_CUSTOMER_ENV:'seasonal-manager-dev'});
    const mod=await Test.createTestingModule({controllers:[CustomerConfirmationController],providers:[{provide:CustomerConfirmationService,useValue:{review,commit}}]}).compile();
    app=mod.createNestApplication();app.setGlobalPrefix('api');await app.listen(0,'127.0.0.1');
    const target=(app.getHttpServer().address() as AddressInfo).port;
    proxy=createServer((incoming,outgoing)=>{
      const headers={...incoming.headers};delete headers.host;
      const forwarded=request({host:'127.0.0.1',port:target,path:incoming.url,method:incoming.method,headers},r=>{outgoing.writeHead(r.statusCode!,r.headers);r.pipe(outgoing);});
      incoming.pipe(forwarded);
    });
    await new Promise<void>(resolve=>proxy.listen(0,'127.0.0.1',resolve));url=`http://127.0.0.1:${(proxy.address() as AddressInfo).port}`;
  });
  afterAll(async()=>{await new Promise<void>(resolve=>proxy.close(()=>resolve()));await app.close();process.env=prior;});
  const post=(route:string,body:unknown,extra:Record<string,string>={})=>fetch(url+'/api/assistant/customer-save/30/'+route,{method:'POST',headers:{'content-type':'application/json','x-proposal-request':'1',origin:'https://seasonal-manager-dev.netlify.app',...extra},body:JSON.stringify(body)});
  it('routes review and commit through the exact Host-stripping proxy without forwarded trust',async()=>{
    const r=await post('review',{revision:1});expect(r.status).toBe(201);const proof=await r.json();
    expect((await post('commit',{confirmationId:proof.confirmationId,fingerprint:proof.fingerprint})).status).toBe(201);
    expect(review).toHaveBeenCalledWith(30,1);expect(commit).toHaveBeenCalledTimes(1);
  });
  it('rejects foreign, insecure and malformed origins without reaching service',async()=>{
    const before=review.mock.calls.length;
    for(const origin of ['https://foreign.invalid','http://seasonal-manager-dev.netlify.app','null','%%%'])expect((await post('review',{revision:1},{origin})).status).toBe(403);
    expect(review).toHaveBeenCalledTimes(before);
  });
  it('rejects missing request proof, spoofed forwarded headers and invalid JSON media type',async()=>{
    const before=review.mock.calls.length;
    expect((await post('review',{revision:1},{'x-proposal-request':'0'})).status).toBe(403);
    expect((await post('review',{revision:1},{origin:'https://foreign.invalid','x-forwarded-host':'seasonal-manager-dev.netlify.app','x-forwarded-proto':'https'})).status).toBe(403);
    expect((await post('review',{revision:1},{'content-type':'text/plain'})).status).toBeGreaterThanOrEqual(400);
    expect(review).toHaveBeenCalledTimes(before);
  });
});
