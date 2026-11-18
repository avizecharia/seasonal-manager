import { fireEvent, render, screen } from '@testing-library/react';
import { SupplierPaymentForm } from './SupplierPaymentForm';
import { emptySupplierPaymentForm, supplierPaymentToInput } from '../../Helpers/Supplier/Supplier.helpers';
import { PaymentMethod, validateSupplierPaymentInput } from '@seasonal-manager/shared-types';

describe('Supplier deferred-check date',()=>{
 it('shows optional date field only for a deferred check and preserves undated check input',()=>{
   globalThis.fetch=vi.fn(async()=>new Response('[]')) as typeof fetch;
   render(<SupplierPaymentForm suppliers={[]} onCreated={vi.fn()}/>);
   expect(screen.queryByLabelText('תאריך פירעון')).toBeNull();
   fireEvent.change(screen.getByLabelText('אמצעי תשלום'),{target:{value:"צ'ק"}});
   fireEvent.mouseDown(screen.getByRole('option',{name:"צ'ק"}));
   fireEvent.click(screen.getByRole('checkbox'));
   expect(screen.getByLabelText('תאריך פירעון')).toBeTruthy();
 });
 it('maps due date into supplier API input and validates before-payment date',()=>{
   const values={...emptySupplierPaymentForm(),supplierId:'1',seasonId:'1',amount:'25',method:PaymentMethod.Check,paidAt:'2026-11-16',dueDate:'2026-12-01',deferredCheck:true};
   expect(supplierPaymentToInput(values)).toMatchObject({supplierId:1,seasonId:1,amount:25,dueDate:Date.parse('2026-12-01T00:00:00Z')});
   expect('value' in validateSupplierPaymentInput(supplierPaymentToInput(values))).toBe(true);
   expect('errors' in validateSupplierPaymentInput(supplierPaymentToInput({...values,dueDate:'2026-11-15'}))).toBe(true);
   expect(supplierPaymentToInput({...values,deferredCheck:false})).not.toHaveProperty('dueDate');
 });
});
