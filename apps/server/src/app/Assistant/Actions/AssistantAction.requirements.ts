import type {AssistantActionKind} from './AssistantAction.contract';

/** Audited against the catalog/business resolvers and shared schemas. This is
 * prompt metadata, never validation or authority. Explicit financial intent is
 * stricter than UI schema defaults: method/status must be supplied on creation.
 * Updates inherit only from the owned current record; supplied lines replace
 * the whole line collection and must themselves be complete. */
export const ACTION_INPUT_REQUIREMENTS = {
 'customer.create':{target:false,explicit:['name']},
 'customer.update':{target:true,explicit:[],minChanges:1},
 'customer.remove':{target:true,explicit:[]},
 'customer.restore':{target:true,explicit:[]},
 'supplier.create':{target:false,explicit:['name']},
 'supplier.update':{target:true,explicit:[],minChanges:1},
 'supplier.remove':{target:true,explicit:[]},
 'supplier.restore':{target:true,explicit:[]},
 'product.create':{target:false,explicit:['name','supplier','basePrice']},
 'product.update':{target:true,explicit:[],minChanges:1},
 'product.remove':{target:true,explicit:[]},
 'product.restore':{target:true,explicit:[]},
 'sale.create':{target:false,explicit:['customer','mode','lines.product','lines.cartons'],modes:['on_spot','on_credit'],forbidden:['status','payment']},
 'order.create':{target:false,explicit:['customer','status','lines.product','lines.cartons'],mode:'pre_order'},
 'order.update':{target:true,explicit:[],minChanges:1,inheritHeaders:['customer','status'],inheritWholeLines:true,suppliedLinesComplete:true},
 'order.cancel':{target:true,explicit:[]},
 'order.activate':{target:true,explicit:[]},
 'order.pickup':{target:true,explicit:[]},
 'purchase.create':{target:false,explicit:['supplier','type','status','lines.product','lines.boxCount','lines.itemsPerBox']},
 'purchase.update':{target:true,explicit:[],minChanges:1,inheritHeaders:['supplier','type','status','consignmentPercent'],inheritWholeLines:true,suppliedLinesComplete:true},
 'purchase.remove':{target:true,explicit:[]},
 'purchase.activate':{target:true,explicit:[]},
 'payment.customer':{target:false,explicit:['customer','amount','method','paidAt'],optionalWhenCheck:['dueDate']},
 'payment.supplier':{target:false,explicit:['supplier','amount','method','paidAt'],optionalWhenCheck:['dueDate']},
 'check.redeem':{target:true,explicit:[]},
 'season.close':{target:false,explicit:[],requiresAllInventoryIntent:true},
} as const satisfies Record<AssistantActionKind,{target:boolean;explicit:readonly string[];[key:string]:unknown}>;

export const PURCHASE_CANDIDATE_REQUIREMENTS={
 'purchase.create':ACTION_INPUT_REQUIREMENTS['purchase.create'],
 'purchase.update':ACTION_INPUT_REQUIREMENTS['purchase.update'],
} as const;
export const PURCHASE_TYPE_REQUIREMENTS = {
 regular:{oneCostOf:['unitCost','boxPrice'],required:[],forbidden:['consignmentPercent']},
 consignment:{oneCostOf:[],required:['consignmentPercent'],forbidden:['unitCost','boxPrice']},
} as const;
const fields=(kind:AssistantActionKind):readonly string[]=>ACTION_INPUT_REQUIREMENTS[kind].explicit;
function headerAndLines(kind:AssistantActionKind):string{
 return fields(kind).filter(p=>!p.startsWith('lines.')).join(',')+',lines '+fields(kind).filter(p=>p.startsWith('lines.')).map(p=>p.slice(6)).join('/');
}
/** Shared by the readable and tagged contracts. Conditional reminders are
 * generated from the same metadata, preventing a generic cost contradiction. */
export function purchaseRequirementsPrompt():string{
 const regular=PURCHASE_TYPE_REQUIREMENTS.regular,consignment=PURCHASE_TYPE_REQUIREMENTS.consignment;
 return 'purchase:'+headerAndLines('purchase.create')+'; regular cost:'+regular.oneCostOf.join(' OR ')+'; consignment:'+consignment.required.join(',')+',NO cost; ';
}
export function actionRequirementsPrompt():string{
 return 'Required: create customer/supplier:'+fields('customer.create').join(',')+'; product:'+fields('product.create').join(',')+'; payment:customer/supplier,'+fields('payment.customer').slice(1).join(',')+'(check dueDate optional); '+purchaseRequirementsPrompt()+
 'order('+ACTION_INPUT_REQUIREMENTS['order.create'].mode+'):'+headerAndLines('order.create')+'; sale:'+headerAndLines('sale.create')+',NO status/payment; close:ALL inventory. Updates:emit explicit changes;server inherits header/whole lines. Season optional:current owned. ';
}
