import { GoodsType, PurchaseStatus } from '@seasonal-manager/shared-types';
import { ExtensionCatalog, mockPurchaseDraft, mockSupplierDraft, newExtensionDraft } from '../Assistant/Helpers/Assistant.extensions-prep';
const scope={ownerId:11,conversationId:1,draftId:'mock-local-only'};
const catalog:ExtensionCatalog={suppliers:[{ownerId:11,id:1,name:'ספק דמה',archived:false},{ownerId:12,id:2,name:'ספק אחר',archived:false}],seasons:[{ownerId:11,id:3,categoryId:4,name:'עונת דמה'}],products:[{ownerId:11,id:5,supplierId:1,categoryId:4,archived:false},{ownerId:12,id:6,supplierId:2,categoryId:4,archived:false}]};
const purchase={seasonId:3,supplierId:1,type:GoodsType.Regular,status:PurchaseStatus.Draft,lines:[{productId:5,boxCount:2,itemsPerBox:10,unitCost:5}]};
describe('supplier/purchase preparation only, no provider or persistence',()=>{
 it('uses supplier schema with optional phone/email and blocks archived duplicate names',()=>{
  const s=newExtensionDraft<any>(scope);
  expect(mockSupplierDraft(s,scope,0,{name:'ספק דמה חדש'},catalog).readyForReview).toBe(true);
  expect(mockSupplierDraft(s,scope,0,{name:'ספק דמה'},catalog).issue).toBe('duplicate_name');
  expect(mockSupplierDraft(s,scope,0,{name:'ספק חדש',email:'bad'},catalog).readyForReview).toBe(false);
  expect(mockSupplierDraft(s,scope,0,{name:'ספק חדש',ownerId:12},catalog).readyForReview).toBe(false);
 });
 it('requires explicit status, reuses units/cartons/cost and duplicate-line schema',()=>{
  const s=newExtensionDraft<any>(scope), update=(p:unknown)=>mockPurchaseDraft(s,scope,0,p,catalog);
  expect(update(purchase)).toMatchObject({readyForReview:true,saveAvailable:false});
  expect(update({...purchase,status:undefined}).issue).toBe('choose_status');
  expect(update({...purchase,lines:[purchase.lines[0],purchase.lines[0]]}).readyForReview).toBe(false);
  expect(update({...purchase,lines:[{...purchase.lines[0],unitCost:-1}]}).readyForReview).toBe(false);
  expect(update({...purchase,lines:[{...purchase.lines[0],boxCount:1.5}]}).readyForReview).toBe(false);
  expect(update({...purchase,type:GoodsType.Consignment,consignmentPercent:70,lines:[{productId:5,boxCount:2,itemsPerBox:10}]}).readyForReview).toBe(true);
  expect(update({...purchase,type:GoodsType.Consignment,consignmentPercent:70}).readyForReview).toBe(false);
 });
 it('rejects foreign/mismatched/archived references without resolving them by the model',()=>{
  const s=newExtensionDraft<any>(scope),update=(p:unknown)=>mockPurchaseDraft(s,scope,0,p,catalog);
  expect(update({...purchase,supplierId:2}).readyForReview).toBe(false);
  expect(update({...purchase,lines:[{...purchase.lines[0],productId:6}]}).readyForReview).toBe(false);
  expect(mockPurchaseDraft(s,scope,0,purchase,{...catalog,products:[{...catalog.products[0],categoryId:99}]}).readyForReview).toBe(false);
  expect(mockPurchaseDraft(s,scope,0,purchase,{...catalog,suppliers:[{...catalog.suppliers[0],archived:true}]}).readyForReview).toBe(false);
 });
 it('does not mutate prior draft; rejects stale revisions and scope mismatch',()=>{
  const s=newExtensionDraft<any>(scope);const r=mockPurchaseDraft(s,scope,0,purchase,catalog);
  expect(s.fields).toBeUndefined();expect(r.state.revision).toBe(1);
  purchase.lines[0].unitCost=8;expect(r.state.fields?.lines[0].unitCost).toBe(5);
  expect(mockPurchaseDraft(r.state,scope,0,purchase,catalog).readyForReview).toBe(false);
  expect(()=>mockPurchaseDraft(s,{...scope,ownerId:12},0,purchase,catalog)).toThrow('invalid_extension_scope');
 });
});
