import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { AuthUser } from '@seasonal-manager/shared-types';
import { PersonalArea } from './PersonalArea';
import * as dal from '../../Services/Auth/Auth.dal';
vi.mock('../../Services/Auth/Auth.dal', () => ({ postProfile: vi.fn(), getMe: vi.fn() }));
const base:AuthUser={id:1,email:'profile@test.local',name:null,role:'user',mustChangePassword:false};
function Mount({ user=base }:{user?:AuthUser}) {const [u,set]=useState(user);return <PersonalArea user={u} onSaved={set} onPasswordChanged={()=>undefined}/>;}
beforeEach(()=>vi.resetAllMocks());
it('email read-only, no ordinary role label, blank name and existing password form',()=>{
 render(<Mount/>);expect(screen.getByText(base.email)).toBeTruthy();expect(screen.queryByText('מנהל מערכת')).toBeNull();expect(screen.getByRole('textbox',{name:'שם'})).toHaveProperty('value','');expect(screen.getByLabelText('סיסמה נוכחית')).toBeTruthy();expect(screen.getAllByRole('textbox')).toHaveLength(1);
});
it('admin-only indicator; name is rendered as text',()=>{render(<Mount user={{...base,role:'admin',name:'<b>name</b>'}}/>);expect(screen.getByText('מנהל מערכת')).toBeTruthy();expect(screen.getByLabelText('שם')).toHaveProperty('value','<b>name</b>');expect(document.querySelector('.personal-area b')).toBeNull();});
it('trims, saves committed name, prevents duplicate submit, preserves separate password form',async()=>{
 let resolve!:(u:AuthUser)=>void;vi.mocked(dal.postProfile).mockImplementation(()=>new Promise(r=>resolve=r));render(<Mount/>);
 fireEvent.change(screen.getByLabelText('שם'),{target:{value:'  אביאל  '}});const form=screen.getByLabelText('שם').closest('form')!;
 act(()=>{fireEvent.submit(form);fireEvent.submit(form);});expect(dal.postProfile).toHaveBeenCalledTimes(1);expect(dal.postProfile).toHaveBeenCalledWith('אביאל');expect(screen.getByRole('button',{name:'שומר...'})).toHaveProperty('disabled',true);
 await act(async()=>resolve({...base,name:'אביאל'}));expect(screen.getByRole('status').textContent).toBe('השם נשמר');expect(screen.getByLabelText('שם')).toHaveProperty('value','אביאל');expect(screen.getByLabelText('סיסמה נוכחית')).toHaveProperty('value','');
});
it('invalid blank/control input does not send',()=>{render(<Mount/>);fireEvent.submit(screen.getByLabelText('שם').closest('form')!);expect(dal.postProfile).not.toHaveBeenCalled();expect(screen.getByRole('alert')).toBeTruthy();});
it('unknown write outcome requires refresh and never claims success',async()=>{
 vi.mocked(dal.postProfile).mockRejectedValue(new Error('Unknown result'));vi.mocked(dal.getMe).mockResolvedValue({...base,name:'Committed'});render(<Mount/>);fireEvent.change(screen.getByLabelText('שם'),{target:{value:'Draft'}});fireEvent.click(screen.getByRole('button',{name:'שמור שם'}));expect(await screen.findByRole('alert')).toHaveProperty('textContent','Unknown result');expect(screen.queryByText('השם נשמר')).toBeNull();expect(screen.getByRole('button',{name:'שמור שם'})).toHaveProperty('disabled',true);fireEvent.click(screen.getByRole('button',{name:'רענן פרטים לפני ניסיון נוסף'}));await waitFor(()=>expect(screen.getByLabelText('שם')).toHaveProperty('value','Committed'));expect(screen.getByRole('button',{name:'שמור שם'})).toHaveProperty('disabled',false);
});
