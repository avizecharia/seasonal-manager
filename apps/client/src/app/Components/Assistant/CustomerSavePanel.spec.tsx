import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CustomerSavePanel } from './CustomerSavePanel';
import { commitCustomerSave, recoverCustomerSave, reviewCustomerSave } from '../../Services/Assistant/Assistant.dal';
vi.mock('../../Services/Assistant/Assistant.dal',()=>({commitCustomerSave:vi.fn(),recoverCustomerSave:vi.fn(),reviewCustomerSave:vi.fn()}));
const proof={confirmationId:'local-proof',fingerprint:'proof',revision:1,expiresAt:Date.now()+60000,fields:{name:'לקוח דמה'}};
const onState=vi.fn();
beforeEach(()=>{vi.resetAllMocks();vi.mocked(recoverCustomerSave).mockResolvedValue({available:true});vi.mocked(reviewCustomerSave).mockResolvedValue(proof);});
afterEach(cleanup);
const show=()=>render(<CustomerSavePanel id={1} revision={1} ready enabled onState={onState}/>);
describe('explicit customer confirmation UI',()=>{
 it('never commits from review; confirms once even with repeated clicks',async()=>{
  let finish!:(v:any)=>void;vi.mocked(commitCustomerSave).mockImplementation(()=>new Promise(r=>finish=r));
  show();fireEvent.click(await screen.findByText('בדוק פרטים לפני יצירה'));
  const confirm=await screen.findByText('מאשר יצירת הלקוח');expect(commitCustomerSave).not.toHaveBeenCalled();
  fireEvent.click(confirm);fireEvent.click(confirm);expect(commitCustomerSave).toHaveBeenCalledTimes(1);
  await act(async()=>finish({customerId:9,name:'לקוח דמה'}));
  expect(await screen.findByText('הלקוח נוצר')).toBeTruthy();
 });
 it('recovers a lost commit response instead of inviting another creation',async()=>{
  vi.mocked(commitCustomerSave).mockRejectedValue(new Error('synthetic_lost_response'));
  vi.mocked(recoverCustomerSave).mockResolvedValueOnce({available:true}).mockResolvedValueOnce({available:true,receipt:{customerId:9,name:'לקוח דמה'}});
  show();fireEvent.click(await screen.findByText('בדוק פרטים לפני יצירה'));fireEvent.click(await screen.findByText('מאשר יצירת הלקוח'));
  expect(await screen.findByText('הלקוח נוצר')).toBeTruthy();expect(commitCustomerSave).toHaveBeenCalledTimes(1);
 });
 it('discards an old in-flight review when the draft revision changes',async()=>{
  let finish!:(v:any)=>void;vi.mocked(reviewCustomerSave).mockImplementation(()=>new Promise(r=>finish=r));
  const view=show();fireEvent.click(await screen.findByText('בדוק פרטים לפני יצירה'));
  view.rerender(<CustomerSavePanel id={1} revision={2} ready enabled onState={onState}/>);
  await act(async()=>finish(proof));
  expect(screen.queryByText('מאשר יצירת הלקוח')).toBeNull();expect(commitCustomerSave).not.toHaveBeenCalled();
 });
 it('hides disabled capability, and does not revive stale id responses',async()=>{
  vi.mocked(recoverCustomerSave).mockResolvedValue({available:false});show();
  await waitFor(()=>expect(onState).toHaveBeenCalledWith(false,false));
  expect(screen.queryByText('בדוק פרטים לפני יצירה')).toBeNull();
 });
});
