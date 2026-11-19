import { assertProfileRequest } from '../Auth/Helpers/Profile.csrf';
import type { Request } from 'express';
const request=(headers:Record<string,string>={},peer='127.0.0.1',protocol='http')=>({headers:{'x-profile-request':'1','content-type':'application/json',host:'localhost:3000',...headers},socket:{remoteAddress:peer},protocol,is:(v:string)=>v==='application/json'&&(headers['content-type']??'application/json')==='application/json'}) as unknown as Request;
describe('profile CSRF boundaries',()=>{
 it('direct matching origin and non-browser requests with header',()=>{expect(()=>assertProfileRequest(request({origin:'http://localhost:3000'}),{})).not.toThrow();expect(()=>assertProfileRequest(request(),{})).not.toThrow();});
 it('permits only exact dev binding over a loopback proxy',()=>{expect(()=>assertProfileRequest(request({origin:'https://seasonal-manager-dev.netlify.app'}),{SITE_NAME:'seasonal-manager-dev'})).not.toThrow();});
 it.each([
  [{origin:'https://evil.invalid'},{SITE_NAME:'seasonal-manager-dev'},'127.0.0.1'],
  [{origin:'https://seasonal-manager-dev.netlify.app'},{SITE_NAME:'other'},'127.0.0.1'],
  [{origin:'https://seasonal-manager-dev.netlify.app'},{SITE_NAME:'seasonal-manager-dev'},'203.0.113.2'],
  [{origin:'https://seasonal-manager-dev.netlify.app',host:'wrong.invalid'},{SITE_NAME:'seasonal-manager-dev'},'127.0.0.1'],
  [{origin:'http://seasonal-manager-dev.netlify.app'},{SITE_NAME:'seasonal-manager-dev'},'127.0.0.1'],
  [{origin:'https://seasonal-manager-dev.netlify.app.evil.invalid'},{SITE_NAME:'seasonal-manager-dev'},'127.0.0.1'],
  [{origin:'null'},{SITE_NAME:'seasonal-manager-dev'},'127.0.0.1'],
  [{origin:'https://user@seasonal-manager-dev.netlify.app'},{SITE_NAME:'seasonal-manager-dev'},'127.0.0.1'],
  [{origin:'http://evil.invalid','x-forwarded-host':'evil.invalid','x-forwarded-proto':'http'},{},'127.0.0.1'],
  [{'x-profile-request':''},{},'127.0.0.1'],
  [{'content-type':'text/plain'},{},'127.0.0.1']
 ] as [Record<string,string>,NodeJS.ProcessEnv,string][])('denies invalid boundary %#',(headers,env,peer)=>expect(()=>assertProfileRequest(request(headers,peer),env)).toThrow());
});
