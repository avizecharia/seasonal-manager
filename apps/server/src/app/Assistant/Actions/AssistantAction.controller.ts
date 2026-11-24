import {AssistantService} from '../Service/Assistant.servise';
import {localReadTurn} from './AssistantAction.local-read-route';
import { Body, Controller, Get, Post, Param, ParseIntPipe, Req, ForbiddenException, Inject, Optional, BadRequestException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { Request } from 'express';
import { AssistantActionCore } from './AssistantAction.core';
import { currentUserId } from '../../Shared/Tenant/Tenant.helpers';
import type { AssistantAction } from './AssistantAction.contract';
export const ACTION_PARSER = 'ASSISTANT_ACTION_PARSER';
@Controller('assistant/actions')
export class AssistantActionController {
    constructor(private readonly core: AssistantActionCore, private readonly ds: DataSource,
    @Optional()
    @Inject(ACTION_PARSER)
    private readonly parser?: {
        interpret(text: string, season: number | undefined, owner: number, conversation: number, previous?: AssistantAction[], pending?: string): Promise<{
            actions?: AssistantAction[];
            reply: string;
            status?: string;
            pending?: string;
            pendingText?: string;
            transport?: string;
        }>;
    }, @Optional() private readonly assistant?:AssistantService) { }
    private csrf(req:Request){
        if(req.headers['x-proposal-request']!=='1'||!req.is('application/json'))throw new ForbiddenException();
        const origin=req.headers.origin;if(!origin)return;
        let parsed:URL;try{parsed=new URL(origin);}catch{throw new ForbiddenException();}
        if(parsed.origin!==origin||!['http:','https:'].includes(parsed.protocol))throw new ForbiddenException();
        if(parsed.host===req.headers.host&&parsed.protocol===`${req.protocol}:`)return;
        const peer=req.socket.remoteAddress;
        const loopback=['127.0.0.1','::1','::ffff:127.0.0.1'].includes(peer??'');
        const local=/^(127\.0\.0\.1|localhost|\[::1\]):[1-9][0-9]{0,4}$/.test(req.headers.host??'');
        if(process.env.SITE_NAME==='seasonal-manager-dev'&&loopback&&local&&origin==='https://seasonal-manager-dev.netlify.app')return;
        throw new ForbiddenException();
    }
    @Get('status')
    status() { return this.core.availability(); }
    @Post(':conversation/review')
    review(
    @Req()
    req: Request,
    @Param('conversation', ParseIntPipe)
    conversation: number,
    @Body()
    body: {
        requestId: string;
        actions: AssistantAction[];
    }) { this.csrf(req); return this.core.review(conversation, body.requestId, body.actions); }
    @Post(':conversation/interpret')
    async interpret(
    @Req()
    req: Request,
    @Param('conversation', ParseIntPipe)
    conversation: number,
    @Body()
    body: {
        text: string;
        currentSeasonId?: number;
        requestId: string;
    }) {
        this.csrf(req);
        if (!this.core.status().enabled)
            throw new ForbiddenException();
        if (!this.parser)
            throw new BadRequestException('פענוח הפעולות עדיין אינו זמין');
        if (typeof body.text !== 'string' || !body.text.trim() || body.text.length > 1500 || !/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.test(body.requestId ?? '') || !Number.isSafeInteger(conversation))
            throw new BadRequestException('הודעה לא תקינה');
        const owner = currentUserId();
        if (!(await this.ds.query('SELECT id FROM assistant_conversation WHERE id=$1 AND "userId"=$2', [conversation, owner])).length)
            throw new ForbiddenException();
        const existing = await this.ds.query('SELECT role,content,"providerContent" FROM assistant_message WHERE "conversationId"=$1 AND "userId"=$2 AND "clientMessageId"=$3 ORDER BY id', [conversation, owner, body.requestId]);
        if (existing.length === 2) {
            if(existing[1].providerContent?.startsWith('[request-state:'))return {reply:existing[1].content,transport:'local_read',preserveReview:true};
            const [review] = await this.ds.query('SELECT id FROM assistant_action_review WHERE owner=$1 AND request_id=$2', [owner, body.requestId]);
            return { reply: existing[1].content, ...(review ? { review: await this.core.recover(review.id) } : {}) };
        }
        const [last]=await this.ds.query('SELECT "providerContent" FROM assistant_message WHERE "conversationId"=$1 AND "userId"=$2 AND role=$3 ORDER BY id DESC LIMIT 1',[conversation,owner,'assistant']);
        const seasons=last?.providerContent?.startsWith('[request-state:')?await this.ds.query('SELECT name FROM season WHERE "userId"=$1',[owner]):[];
        if(localReadTurn(body.text,last?.providerContent,seasons.map((s:{name:string})=>s.name))){
            if(!this.assistant)throw new BadRequestException('קריאת הנתונים המקומית אינה פעילה');
            const turn=await this.assistant.sendLocal(conversation,{clientMessageId:body.requestId,content:body.text,currentSeasonId:body.currentSeasonId});
            return {reply:turn.assistant.content,transport:'local_read',preserveReview:true};
        }
        const [context] = await this.ds.query('SELECT actions,pending FROM assistant_action_context WHERE owner=$1 AND conversation=$2 AND updated_at>$3', [owner, conversation, Date.now() - 1800000]);
        const previous = context?.actions ?? await this.core.latestActions(conversation);
        await this.core.invalidate(conversation);
        const out = await this.parser.interpret(body.text, body.currentSeasonId, owner, conversation, previous, context?.pending);
        const recognized = (out.status === 'recognized' || out.status === 'unchanged') || (!out.status && out.actions?.length);
        const review = recognized && out.actions?.length ? await this.core.review(conversation, body.requestId, out.actions) : undefined;
        await this.ds.transaction(async (m) => { await m.query('INSERT INTO assistant_action_context(owner,conversation,actions,pending,updated_at) VALUES($1,$2,$3,$4,$5) ON CONFLICT(owner,conversation) DO UPDATE SET actions=EXCLUDED.actions,pending=EXCLUDED.pending,updated_at=EXCLUDED.updated_at', [owner, conversation, JSON.stringify(recognized ? out.actions ?? [] : out.status === 'clarification' || out.status === 'unchanged' ? previous : []), (out.pendingText ?? out.pending ?? null)?.slice(0, 6000), Date.now()]); for (const [role, content] of [['user', body.text], ['assistant', out.reply]])
            await m.query('INSERT INTO assistant_message("userId","conversationId",role,content,"clientMessageId","createdAt") VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT ("conversationId","clientMessageId",role) DO NOTHING', [owner, conversation, role, content, body.requestId, Date.now()]); await m.query('UPDATE assistant_conversation SET "updatedAt"=$1 WHERE id=$2 AND "userId"=$3', [Date.now(), conversation, owner]); });
        return { reply: out.reply, transport: out.transport ?? 'none', ...(review ? { review } : {}) };
    }
    @Post('review/:id/edit')
    edit(
    @Req()
    req: Request,
    @Param('id')
    id: string) { this.csrf(req); return this.core.decline(id, true); }
    @Post('review/:id/cancel')
    decline(
    @Req()
    req: Request,
    @Param('id')
    id: string) { this.csrf(req); return this.core.decline(id); }
    @Get('review/:id')
    recover(
    @Param('id')
    id: string) { return this.core.recover(id); }
    @Post('review/:id/confirm')
    confirm(
    @Req()
    req: Request,
    @Param('id')
    id: string,
    @Body()
    body: {
        fingerprint: string;
    }) { this.csrf(req); return this.core.commit(id, body.fingerprint); }
}
