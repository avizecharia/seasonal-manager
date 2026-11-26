import {createPurchaseSchema,updatePurchaseSchema} from '@seasonal-manager/shared-types';
import {ACTION_INPUT_REQUIREMENTS,actionRequirementsPrompt,PURCHASE_CANDIDATE_REQUIREMENTS as actions,PURCHASE_TYPE_REQUIREMENTS as types,purchaseRequirementsPrompt} from './AssistantAction.requirements';
const base={seasonId:1,supplierId:2,status:'draft',lines:[{productId:3,boxCount:2,itemsPerBox:50}]};
describe('audited purchase prompt requirements',()=>{
 it('records create versus owned-update behavior explicitly',()=>{expect(actions['purchase.create'].explicit).toEqual(['supplier','type','status','lines.product','lines.boxCount','lines.itemsPerBox']);expect(actions['purchase.create'].target).toBe(false);expect(actions['purchase.update'].inheritWholeLines).toBe(true);expect(actions['purchase.update'].suppliedLinesComplete).toBe(true);expect(actions['purchase.update'].explicit).toEqual([]);});
 for(const schema of [createPurchaseSchema,updatePurchaseSchema])describe(schema===createPurchaseSchema?'create':'update',()=>{
  const validate=(type:string,line:Record<string,unknown>,extra={})=>schema.validate({...base,...(schema===updatePurchaseSchema?{expectedRevision:1}:{}),type,...extra,lines:[{...base.lines[0],...line}]},{convert:false,allowUnknown:false}).error;
  it.each(types.regular.oneCostOf)('regular requires one permitted cost basis: %s',cost=>{expect(validate('regular',{[cost]:0})).toBeUndefined();expect(validate('regular',{[cost]:100})).toBeUndefined();});
  it('regular rejects absent cost, two costs and consignment percentage',()=>{expect(validate('regular',{})).toBeDefined();expect(validate('regular',{unitCost:1,boxPrice:50})).toBeDefined();expect(validate('regular',{unitCost:1},{consignmentPercent:25})).toBeDefined();});
  it('consignment requires percentage and forbids either cost basis',()=>{expect(validate('consignment',{}, {consignmentPercent:25})).toBeUndefined();expect(validate('consignment',{})).toBeDefined();for(const cost of types.consignment.forbidden)expect(validate('consignment',{[cost]:1},{consignmentPercent:25})).toBeDefined();});
 });
 it('renders the conditional rule and never demands a consignment cost',()=>{const text=purchaseRequirementsPrompt();expect(text).toContain('purchase:supplier,type,status,lines product/boxCount/itemsPerBox');expect(text).toContain('regular cost:unitCost OR boxPrice');expect(text).toContain('consignment:consignmentPercent,NO cost');expect(actionRequirementsPrompt()).toContain('Updates:emit explicit changes;server inherits header/whole lines');expect(text.match(/regular cost:/g)).toHaveLength(1);});
});

import {ACTION_WIRE_KIND_CODES,parseActionCandidates,ACTION_DIRECT_SYSTEM} from './AssistantAction.candidate';
import {createPaymentSchema,createSupplierPaymentSchema} from '@seasonal-manager/shared-types';
describe('all-kind conditional contract audit',()=>{
 it('covers exactly all26 supported kinds and only canonical candidate fields/target shapes',()=>{
  expect(Object.keys(ACTION_INPUT_REQUIREMENTS).sort()).toEqual(Object.values(ACTION_WIRE_KIND_CODES).sort());
  for(const [kind,rule] of Object.entries(ACTION_INPUT_REQUIREMENTS)){
   const candidate={kind,...(rule.target?{target:{label:'Audit target',evidence:'Audit target'}}:{}),fields:(rule.explicit as readonly string[]).map(path=>({path:path.replace(/^lines\./,'lines.0.'),value:'Audit value',evidence:'Audit value'}))};
   expect(parseActionCandidates({outcome:'propose',candidates:[candidate]})).not.toBeNull();
  }
 });
 it('keeps every sale mode with explicit status only for preorder, not a payment default',()=>{
  expect(ACTION_INPUT_REQUIREMENTS['sale.create'].modes).toEqual(['on_spot','on_credit']);expect(ACTION_INPUT_REQUIREMENTS['order.create'].mode).toBe('pre_order');expect(ACTION_INPUT_REQUIREMENTS['order.create'].explicit).toContain('status');expect(ACTION_INPUT_REQUIREMENTS['sale.create'].forbidden).toEqual(['status','payment']);
 });
 it.each([createPaymentSchema,createSupplierPaymentSchema])('does not promote optional check dueDate to a mandatory input',schema=>{
  const party=schema===createPaymentSchema?{customerId:2}:{supplierId:2};const input={seasonId:1,...party,amount:10,method:'check',paidAt:Date.UTC(2026,0,1)};
  expect(schema.validate(input,{convert:false,allowUnknown:false}).error).toBeUndefined();expect(schema.validate({...input,dueDate:Date.UTC(2025,0,1)},{convert:false,allowUnknown:false}).error).toBeDefined();expect(schema.validate({...input,method:'cash',dueDate:Date.UTC(2026,0,1)},{convert:false,allowUnknown:false}).error).toBeDefined();
 });
 it('requires explicit closing intent but never leaks stored values or invents defaults',()=>{expect(ACTION_INPUT_REQUIREMENTS['season.close'].requiresAllInventoryIntent).toBe(true);for(const phrase of ['close:ALL inventory','check dueDate optional','regular cost:unitCost OR boxPrice','consignment:consignmentPercent,NO cost','order(pre_order):','No database is sent','Never emit inferred defaults'])expect(ACTION_DIRECT_SYSTEM).toContain(phrase);expect(ACTION_DIRECT_SYSTEM).not.toContain('purchase prices remain required');});
});
