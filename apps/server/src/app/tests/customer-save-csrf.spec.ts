import type { Request } from 'express';
import { assertCustomerSaveRequest } from '../Assistant/Helpers/CustomerSave.csrf';
const dev = { SITE_NAME: 'seasonal-manager-dev', ASSISTANT_CUSTOMER_ENV: 'seasonal-manager-dev' };
const origin = 'https://seasonal-manager-dev.netlify.app';
function req(headers: Record<string,string> = {}, peer = '127.0.0.1', protocol = 'http') {
  return { headers: { host: '127.0.0.1:35671', 'x-proposal-request': '1', origin, ...headers },
    socket: {remoteAddress:peer}, protocol, is:(type:string) => type === 'application/json' } as unknown as Request;
}
describe('customer save CSRF behind the dev Netlify loopback proxy', () => {
  it('accepts exact HTTPS dev origin after wrapper strips Host, without forwarded headers', () => {
    expect(()=>assertCustomerSaveRequest(req(),dev)).not.toThrow();
  });
  it.each(['https://foreign.invalid','http://seasonal-manager-dev.netlify.app','https://seasonal-manager-dev.netlify.app.evil.invalid','https://seasonal-manager-dev.netlify.app:444','https://seasonal-manager-dev.netlify.app/path','https://evil@seasonal-manager-dev.netlify.app','null','%%%'])('rejects wrong or malformed origin %s', value => {
    expect(()=>assertCustomerSaveRequest(req({origin:value}),dev)).toThrow();
  });
  it.each([{}, {...dev,SITE_NAME:'seasonal-manager'}, {...dev,ASSISTANT_CUSTOMER_ENV:'other'}])('requires both deployment bindings',env=>{
    expect(()=>assertCustomerSaveRequest(req(),env)).toThrow();
  });
  it.each(['10.0.0.1','203.0.113.8',undefined])('rejects untrusted proxy peer %s',peer=>{
    const r=req();Object.defineProperty(r.socket,'remoteAddress',{value:peer});
    expect(()=>assertCustomerSaveRequest(r,dev)).toThrow();
  });
  it('does not trust spoofed forwarded headers or production origin',()=>{
    const r=req({origin:'https://foreign.invalid','x-forwarded-host':'seasonal-manager-dev.netlify.app','x-forwarded-proto':'https','forwarded':'host=seasonal-manager-dev.netlify.app;proto=https'});
    expect(()=>assertCustomerSaveRequest(r,dev)).toThrow();
    expect(()=>assertCustomerSaveRequest(req({origin:'https://seasonal-manager.netlify.app'}),dev)).toThrow();
  });
  it('requires the proposal header and JSON independently of origin',()=>{
    expect(()=>assertCustomerSaveRequest(req({'x-proposal-request':'0'}),dev)).toThrow();
    const r=req();r.is=()=>false;expect(()=>assertCustomerSaveRequest(r,dev)).toThrow();
  });
  it('preserves direct same-origin and header-protected nonbrowser requests',()=>{
    expect(()=>assertCustomerSaveRequest(req({origin:'http://127.0.0.1:35671'}),{})).not.toThrow();
    const r=req();delete r.headers.origin;expect(()=>assertCustomerSaveRequest(r,{})).not.toThrow();
  });
  it('does not let a scheme mismatch use the direct same-host rule',()=>{
    expect(()=>assertCustomerSaveRequest(req({origin:'https://127.0.0.1:35671'}),{})).toThrow();
  });
});
