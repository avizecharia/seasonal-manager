import { toDueChecks, todayInIsrael } from '../Payment/Helpers/Payment.helpers';
import { PaymentEntity } from '../entities/entities';
import { PaymentDirection } from '@seasonal-manager/shared-types';

describe('check alerts both directions',()=>{
 it('includes due-today and overdue, excludes redeemed/undated/far future, with explicit party',()=>{
   const row=(id:number,direction:PaymentDirection,dueDate:string|null,redeemedAt:string|null=null)=>({id,direction,dueDate,redeemedAt,amount:id,customer:{name:'לקוח'},supplier:{name:'ספק'}} as PaymentEntity);
   const result=toDueChecks([
     row(1,PaymentDirection.FromCustomer,'2026-11-16'),row(2,PaymentDirection.ToSupplier,'2026-11-16'),
     row(3,PaymentDirection.ToSupplier,'2026-11-15'),row(4,PaymentDirection.ToSupplier,'2026-12-01'),
     row(5,PaymentDirection.ToSupplier,null),row(6,PaymentDirection.ToSupplier,'2026-11-16','2026-11-16'),
   ],'2026-11-16');
   expect(result.map(p=>p.id)).toEqual([3,1,2]);
   expect(result.find(p=>p.id===2)).toMatchObject({direction:'to_supplier',partyName:'ספק',daysLeft:0});
   expect(result.find(p=>p.id===1)).toMatchObject({direction:'from_customer',partyName:'לקוח',daysLeft:0});
 });
 it('uses Israel calendar day at UTC midnight boundary',()=>{
   jest.useFakeTimers().setSystemTime(new Date('2026-11-16T22:30:00Z'));
   expect(todayInIsrael()).toBe('2026-11-17');
   jest.useRealTimers();
 });
});
