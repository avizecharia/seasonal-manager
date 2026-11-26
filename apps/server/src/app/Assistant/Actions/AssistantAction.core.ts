import {realActionOwner,RealActionScopePolicy} from './AssistantAction.real-policy';
import { BadRequestException, ConflictException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { createHash, randomUUID, timingSafeEqual } from 'crypto';
import { DataSource, EntityManager } from 'typeorm';
import { currentUserId } from '../../Shared/Tenant/Tenant.helpers';
import type { AssistantAction, AssistantActionAdapter, AssistantActionResult } from './AssistantAction.contract';
const TABLES = ['product_category', 'season', 'supplier', 'product', 'purchase', 'purchase_line', 'goods_receipt', 'box', 'customer', 'sale', 'cancelled_order', 'payment', 'expense'] as const;
const stable = (x: unknown): string => JSON.stringify(x, (_k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v);
const hash = (x: unknown) => createHash('sha256').update(stable(x)).digest('hex');
/** Internal provisioning/validation helper. Caller must already own an active transaction. */
export async function assistantBusinessSnapshot(m:EntityManager,owner:number){if(!m.queryRunner?.isTransactionActive)throw new Error('active_transaction_required');const data:unknown[]=[];for(const table of TABLES){const rows=await m.query(`SELECT * FROM "${table}" WHERE "userId"=$1 ORDER BY id FOR UPDATE`,[owner]);data.push([table,rows]);}return hash(data);}

class PreviewRollback {
    constructor(readonly value: AssistantActionResult[], readonly snapshot: string) { }
}
export type AssistantSourceGuard = (manager: EntityManager, binding: Readonly<Record<string, unknown>>, owner: number, conversation: number, phase: 'review' | 'commit') => Promise<void>;
export interface AssistantActionPolicy {
    assert(manager: EntityManager, owner: number, conversation: number, phase: 'review' | 'commit', businessSnapshot: string): Promise<void>;
    afterCommit(manager: EntityManager, owner: number, conversation: number, newBusinessSnapshot: string): Promise<void>;
}
export class AssistantActionCore {
    constructor(private readonly ds: DataSource, private readonly adapters: AssistantActionAdapter[], private readonly enabled = () => process.env.SITE_NAME === 'seasonal-manager-dev' && process.env.ASSISTANT_ACTIONS_ENABLED === '1' && (currentUserId() === 11 || realActionOwner() === currentUserId()), private readonly sourceGuard?: AssistantSourceGuard, private readonly policy?: AssistantActionPolicy) { }
    status() { return { enabled: this.enabled(), mode: realActionOwner()===currentUserId()?'owner_text_only':'synthetic_dev_only' }; }
    async availability(){const s=this.status();if(s.mode!=='owner_text_only'||!s.enabled)return s;try{await this.ds.transaction(m=>new RealActionScopePolicy().grant(m,currentUserId()));return s;}catch{return {...s,enabled:false};}}
    private reviewId(id: string) { if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))
        throw new BadRequestException('מזהה אישור לא תקין'); }
    private gate() { if (!this.enabled())
        throw new ServiceUnavailableException('פעולות הצ׳אט אינן פעילות בחשבון הזה'); }
    private async lock(m: EntityManager, owner: number) { await m.query('SELECT pg_advisory_xact_lock(7311002,$1)', [owner]); await m.query('SELECT id FROM app_user WHERE id=$1 FOR UPDATE', [owner]); }
    private async ownConversation(m: EntityManager, id: number, owner: number, sourcePermission?: unknown) { const [row] = await m.query('SELECT id,kind FROM assistant_conversation WHERE id=$1 AND "userId"=$2', [id, owner]); if (!row)
        throw new NotFoundException('השיחה לא נמצאה'); if (row.kind === 'assistant' && sourcePermission)
        throw new ConflictException('אישור מקור אינו שייך לשיחה רגילה'); if (row.kind !== 'assistant' && !sourcePermission)
        throw new ConflictException('נדרש אישור מקור תקף לשיחה הזו'); }
    private snapshot(m:EntityManager,owner:number){return assistantBusinessSnapshot(m,owner);}
    private boundActions(actions: AssistantAction[], binding?: Record<string, unknown>) { if (binding && binding.actionsHash !== hash(actions))
        throw new ConflictException('הפעולות אינן תואמות לאישור המקור'); }
    private validate(actions: AssistantAction[]) { if (!Array.isArray(actions) || !actions.length || actions.length > 12 || stable(actions).length > 24000)
        throw new BadRequestException('קבוצת פעולות לא תקינה'); const refs = new Set<string>(); for (const a of actions) {
        if (!a || Object.keys(a).some(k => !['kind', 'targetId', 'input', 'ref'].includes(k)) || !this.adapters.some(x => x.supports(a.kind)))
            throw new BadRequestException('פעולה לא נתמכת');
        if (a.targetId !== undefined && (!Number.isSafeInteger(a.targetId) || a.targetId < 1))
            throw new BadRequestException('מזהה לא תקין');
        if (a.ref) {
            if (!/^[a-zA-Z][a-zA-Z0-9_]{0,30}$/.test(a.ref) || refs.has(a.ref))
                throw new BadRequestException('הפניה לא תקינה');
            refs.add(a.ref);
        }
    } }
    private resolve(x: unknown, refs: Map<string, number>): unknown { if (Array.isArray(x))
        return x.map(v => this.resolve(v, refs)); if (x && typeof x === 'object') {
        const o = x as Record<string, unknown>;
        if (Object.keys(o).length === 1 && typeof o.$ref === 'string') {
            const id = refs.get(o.$ref);
            if (!id)
                throw new BadRequestException('חסרה פעולה קודמת להפניה');
            return id;
        }
        return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, this.resolve(v, refs)]));
    } return x; }
    private async apply(m: EntityManager, actions: AssistantAction[], owner: number) { const results: AssistantActionResult[] = [], refs = new Map<string, number>(); for (const a of actions) {
        const adapter = this.adapters.find(x => x.supports(a.kind))!;
        const resolved = { ...a, input: this.resolve(a.input, refs) as Record<string, unknown> };
        const out = await adapter.apply(m, resolved, { ownerId: owner, now: Date.now() });
        if (a.ref) {
            if (!out.createdId)
                throw new BadRequestException('הפעולה אינה יוצרת רשומה להפניה');
            refs.set(a.ref, out.createdId);
        }
        results.push(out);
    } return results; }
    async review(conversation: number, requestId: string, actions: AssistantAction[], sourcePermission?: Record<string, unknown>) {
        this.gate();
        this.validate(actions);
        this.boundActions(actions, sourcePermission);
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId))
            throw new BadRequestException('מזהה בקשה לא תקין');
        const owner = currentUserId();
        const known = await this.ds.transaction(async (m) => { await this.lock(m, owner); await this.ownConversation(m, conversation, owner, sourcePermission); const [old] = await m.query('SELECT * FROM assistant_action_review WHERE owner=$1 AND request_id=$2', [owner, requestId]); if (old && (old.conversation !== conversation || stable(old.actions) !== stable(actions) || stable(old.source_permission ?? null) !== stable(sourcePermission ?? null)))
            throw new ConflictException('הבקשה השתנתה'); return old; });
        if (known)
            return this.view(known);
        let preview!: PreviewRollback;
        try {
            await this.ds.transaction('SERIALIZABLE', async (m) => { await this.lock(m, owner); await this.ownConversation(m, conversation, owner, sourcePermission); if (sourcePermission) {
                if (!this.sourceGuard)
                    throw new ServiceUnavailableException('אישור מקור אינו זמין');
                await this.sourceGuard(m, sourcePermission, owner, conversation, 'review');
            } const snapshot = await this.snapshot(m, owner); if (!sourcePermission) { if(!this.policy) throw new ServiceUnavailableException('נדרשת הרשאת סביבת בדיקה מאומתת'); await this.policy.assert(m, owner, conversation, 'review', snapshot); } const result = await this.apply(m, actions, owner); throw new PreviewRollback(result, snapshot); });
        }
        catch (e) {
            if (!(e instanceof PreviewRollback)) {
                if ((e as any)?.code === '40001')
                    throw new ConflictException('הנתונים השתנו, צריך לבדוק ולאשר מחדש');
                throw e;
            }
            preview = e;
        }
        return this.ds.transaction(async (m) => {
            await this.lock(m, owner);
            await this.ownConversation(m, conversation, owner, sourcePermission);
            const old = (await m.query('SELECT * FROM assistant_action_review WHERE owner=$1 AND request_id=$2', [owner, requestId]))[0];
            if (old) {
                if (old.conversation !== conversation || stable(old.actions) !== stable(actions) || stable(old.source_permission ?? null) !== stable(sourcePermission ?? null))
                    throw new ConflictException('הבקשה השתנתה');
                return this.view(old);
            }
            await m.query('UPDATE assistant_action_review SET expires=0 WHERE owner=$1 AND conversation=$2 AND receipt IS NULL', [owner, conversation]);
            const id = randomUUID(), expires = Date.now() + 120000, fingerprint = hash({ owner, conversation, requestId, actions, sourcePermission: sourcePermission ?? null, snapshot: preview.snapshot, expires });
            const safe = preview.value.map(({ createdId, ...r }) => r);
            const [row] = await m.query('INSERT INTO assistant_action_review(id,owner,request_id,conversation,actions,snapshot,fingerprint,preview,expires,created_at,source_permission) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *', [id, owner, requestId, conversation, JSON.stringify(actions), preview.snapshot, fingerprint, JSON.stringify(safe), expires, Date.now(), sourcePermission ? JSON.stringify(sourcePermission) : null]);
            return this.view(row);
        });
    }
    private view(row: any) { return { confirmationId: row.id, fingerprint: row.fingerprint, expiresAt: Number(row.expires), items: row.preview, receipt: row.receipt ?? null }; }
    async invalidate(conversation: number) { await this.ds.query('UPDATE assistant_action_review SET expires=0 WHERE owner=$1 AND conversation=$2 AND receipt IS NULL', [currentUserId(), conversation]); }
    async decline(id: string, keepContext = false) { this.gate(); this.reviewId(id); await this.ds.query('UPDATE assistant_action_review SET expires=0 WHERE id=$1 AND owner=$2 AND receipt IS NULL', [id, currentUserId()]); if (!keepContext)
        await this.ds.query('DELETE FROM assistant_action_context WHERE owner=$1 AND conversation IN (SELECT conversation FROM assistant_action_review WHERE id=$2 AND owner=$1)', [currentUserId(), id]); return { cancelled: true }; }
    async latestActions(conversation: number) { const [r] = await this.ds.query('SELECT actions FROM assistant_action_review WHERE owner=$1 AND conversation=$2 AND receipt IS NULL AND expires>$3 ORDER BY created_at DESC LIMIT 1', [currentUserId(), conversation, Date.now()]); return (r?.actions ?? []) as AssistantAction[]; }
    async recover(id: string) { this.gate(); this.reviewId(id); const [r] = await this.ds.query('SELECT * FROM assistant_action_review WHERE id=$1 AND owner=$2', [id, currentUserId()]); if (!r)
        throw new NotFoundException(); return this.view(r); }
    async commit(id: string, fingerprint: string) { this.gate(); this.reviewId(id); const owner = currentUserId(); try {
        return await this.ds.transaction('SERIALIZABLE', async (m) => { await this.lock(m, owner); const [r] = await m.query('SELECT * FROM assistant_action_review WHERE id=$1 AND owner=$2 FOR UPDATE', [id, owner]); if (!r)
            throw new NotFoundException(); if (typeof fingerprint !== 'string' || fingerprint.length !== 64 || !timingSafeEqual(Buffer.from(r.fingerprint), Buffer.from(fingerprint)))
            throw new ConflictException('האישור אינו תואם'); if (r.receipt)
            return r.receipt; if (Number(r.expires) <= Date.now())
            throw new ConflictException('האישור פג, צריך לבדוק מחדש'); await this.ownConversation(m, r.conversation, owner, r.source_permission); const currentSnapshot = await this.snapshot(m, owner); if (currentSnapshot !== r.snapshot)
            throw new ConflictException('הנתונים השתנו, צריך לבדוק ולאשר מחדש'); if (!r.source_permission) { if(!this.policy) throw new ServiceUnavailableException('נדרשת הרשאת סביבת בדיקה מאומתת'); await this.policy.assert(m, owner, r.conversation, 'commit', currentSnapshot); } this.validate(r.actions); this.boundActions(r.actions, r.source_permission ?? undefined); if (r.source_permission) {
            if (!this.sourceGuard)
                throw new ServiceUnavailableException('אישור מקור אינו זמין');
            await this.sourceGuard(m, r.source_permission, owner, r.conversation, 'commit');
        } const items = await this.apply(m, r.actions, owner); if (this.policy && !r.source_permission)
            await this.policy.afterCommit(m, owner, r.conversation, await this.snapshot(m, owner)); const receipt = { id, items, refresh: [...new Set(items.flatMap(x => x.refresh))], savedAt: Date.now() }; await m.query('INSERT INTO assistant_message("userId","conversationId",role,content,"clientMessageId","createdAt") VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT ("conversationId","clientMessageId",role) DO NOTHING', [owner, r.conversation, 'assistant', 'כל הפעולות שאושרו נשמרו בהצלחה.', id, Date.now()]); await m.query('DELETE FROM assistant_action_context WHERE owner=$1 AND conversation=$2', [owner, r.conversation]); await m.query('UPDATE assistant_action_review SET receipt=$1 WHERE id=$2', [JSON.stringify(receipt), id]); return receipt; });
    }
    catch (e) {
        if ((e as any)?.code === '40001') {
            const [r] = await this.ds.query('SELECT * FROM assistant_action_review WHERE id=$1 AND owner=$2', [id, owner]);
            if (r?.receipt && r.fingerprint === fingerprint)
                return r.receipt;
            throw new ConflictException('הנתונים השתנו, צריך לבדוק ולאשר מחדש');
        }
        throw e;
    } }
}
