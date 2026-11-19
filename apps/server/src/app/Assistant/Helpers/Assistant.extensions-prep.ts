import { createPurchaseSchema, createSupplierSchema, type CreatePurchaseInput, type CreateSupplierInput, PurchaseStatus } from '@seasonal-manager/shared-types';
/** PREPARATION ONLY. Not registered, no provider/DAL/endpoint, no persistence.
 * A mock supplies full candidate fields. No model IDs, defaults, save or nested creation. */
export interface ExtensionScope { ownerId:number; conversationId:number; draftId:string; }
export interface ExtensionDraft<T> extends ExtensionScope { revision:number; fields?:T; cancelled:boolean; }
export interface ExtensionCatalog {
 suppliers: {ownerId:number;id:number;name:string;archived:boolean}[];
 seasons: {ownerId:number;id:number;categoryId:number;name:string}[];
 products: {ownerId:number;id:number;supplierId:number;categoryId:number;archived:boolean}[];
}
const bound=(state:ExtensionDraft<unknown>,scope:ExtensionScope)=>{
 if(![scope.ownerId,scope.conversationId].every(n=>Number.isSafeInteger(n)&&n>0)||!scope.draftId||state.ownerId!==scope.ownerId||state.conversationId!==scope.conversationId||state.draftId!==scope.draftId||!Number.isSafeInteger(state.revision)||state.revision<0||state.revision>80||typeof state.cancelled!=='boolean')throw Error('invalid_extension_scope');
};
export const newExtensionDraft=<T>(scope:ExtensionScope):ExtensionDraft<T>=>{const state={...scope,revision:0,cancelled:false};bound(state,scope);return state;};
const canon=(s:string)=>s.normalize('NFC').trim().replace(/\s+/gu,' ').toLowerCase();
export function mockSupplierDraft(state:ExtensionDraft<CreateSupplierInput>,scope:ExtensionScope,revision:number,candidate:unknown,catalog:ExtensionCatalog){
 bound(state,scope);
 const invalid = state.cancelled||revision!==state.revision||state.revision>=80||createSupplierSchema.validate(candidate,{convert:false,allowUnknown:false}).error;
 if(invalid)return {state,readyForReview:false,saveAvailable:false as const,issue:'invalid_or_stale' as const};
 const fields=structuredClone(candidate as CreateSupplierInput);
 if(catalog.suppliers.some(s=>s.ownerId===scope.ownerId&&canon(s.name)===canon(fields.name)))return {state,readyForReview:false,saveAvailable:false as const,issue:'duplicate_name' as const};
 return {state:{...state,revision:state.revision+1,fields},readyForReview:true,saveAvailable:false as const,issue:null};
}
export function mockPurchaseDraft(state:ExtensionDraft<CreatePurchaseInput>,scope:ExtensionScope,revision:number,candidate:unknown,catalog:ExtensionCatalog){
 bound(state,scope);
 const invalid=state.cancelled||revision!==state.revision||state.revision>=80||createPurchaseSchema.validate(candidate,{convert:false,allowUnknown:false}).error;
 if(invalid)return {state,readyForReview:false,saveAvailable:false as const,issue:'invalid_or_stale' as const};
 const fields=structuredClone(candidate as CreatePurchaseInput);
 // Explicit choice, never silently apply the ordinary form's draft default.
 if(![PurchaseStatus.Draft,PurchaseStatus.Active].includes(fields.status!))return {state,readyForReview:false,saveAvailable:false as const,issue:'choose_status' as const};
 const suppliers=catalog.suppliers.filter(s=>s.ownerId===scope.ownerId&&s.id===fields.supplierId&&!s.archived);
 const seasons=catalog.seasons.filter(s=>s.ownerId===scope.ownerId&&s.id===fields.seasonId);
 if(suppliers.length!==1||seasons.length!==1||fields.lines.some(l=>catalog.products.filter(p=>p.ownerId===scope.ownerId&&p.id===l.productId&&p.supplierId===fields.supplierId&&p.categoryId===seasons[0].categoryId&&!p.archived).length!==1))return {state,readyForReview:false,saveAvailable:false as const,issue:'unresolved_owned_reference' as const};
 return {state:{...state,revision:state.revision+1,fields},readyForReview:true,saveAvailable:false as const,issue:null};
}
