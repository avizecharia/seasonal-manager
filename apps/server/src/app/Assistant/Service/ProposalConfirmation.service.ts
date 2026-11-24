import { ProposalReceiptEntity } from "../ProposalConfirmation.entities";
import {
  Injectable,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import { DataSource, EntityManager } from "typeorm";
import { randomUUID } from "crypto";
import { SaleEntity, CancelledOrderEntity } from "../../entities/entities";
import { SaleService } from "../../Transactions/Sale/Service/Sale.servise";
import { SaleDal, SaleTx } from "../../Transactions/Sale/Dal/Sale.dal";
import { currentUserId } from "../../Shared/Tenant/Tenant.helpers";
import {
  SaleMode,
  ProposalSaveReceipt,
  ProposalSaveReview,
  ProposalSaveTarget,
} from "@seasonal-manager/shared-types";
import { ProposalFixtureRegistry } from "./Proposal.fixture";
import { ProposalPreflight, PreflightManifest } from "./Proposal.preflight";
import { proposalSaveLock, proposalSaveFence, assertNoActionReceipt } from "./ProposalSave.guard";
@Injectable()
export class ProposalConfirmationService {
  constructor(
    private readonly ds: DataSource,
    private readonly fixtures: ProposalFixtureRegistry,
  ) {}
  private async tx<T>(
    conversation: number,
    work: (m: EntityManager) => Promise<T>,
  ) {
    return this.ds.transaction(async (m) => {
      await proposalSaveLock(m, currentUserId(), conversation);
      return work(m);
    });
  }
  private async proposal(m: EntityManager, id: number) {
    const [row] = await m.query(
      'SELECT p.* FROM assistant_order_proposal p JOIN assistant_conversation c ON c.id=p."conversationId" AND c."userId"=p."userId" WHERE p."conversationId"=$1 AND p."userId"=$2 AND c.kind=$3 FOR UPDATE OF c,p',
      [id, currentUserId(), "order_proposal"],
    );
    if (!row || row.catalogVersion !== 3)
      throw new NotFoundException("eligible_proposal_not_found");
    return row;
  }
  private async saved(
    m: EntityManager,
    conversation: number,
  ): Promise<ProposalSaveReceipt | undefined> {
    const r = await m.findOneBy(ProposalReceiptEntity, {
      owner: currentUserId(),
      conversation,
    });
    return r?.result;
  }
  async status() {
    try {
      return {
        available: true,
        enabled: this.fixtures.active(await this.fixtures.find()),
        mode: "managed_fake_only" as const,
      };
    } catch {
      return {
        available: false,
        enabled: false,
        mode: "managed_fake_only" as const,
      };
    }
  }
  async review(
    conversation: number,
    revision: number,
    action: "draft" | "active",
  ): Promise<ProposalSaveReview> {
    return this.tx(conversation, async (m) => {
      await assertNoActionReceipt(m, currentUserId(), conversation);
      const fixture = await this.fixtures.required(m);
      const row = await this.proposal(m, conversation);
      if (await this.saved(m, conversation))
        throw new ConflictException("already_saved");
      const [rate] = await m.query(
        "SELECT count(*)::int AS n FROM assistant_confirmation WHERE owner=$1 AND created_at>$2",
        [currentUserId(), Date.now() - 60000],
      );
      if (rate.n >= 20) throw new ConflictException("review_limit");
      const preflight = new ProposalPreflight(
        this.ds,
        fixture.binding.packs,
        3,
      );
      const manifest = await preflight.inspectInTransaction(
        m,
        conversation,
        revision,
        {
          mode: SaleMode.PreOrder,
          status: action as PreflightManifest["choice"]["status"],
        },
      );
      if (manifest.lines.length > 20 || JSON.stringify(manifest).length > 64000)
        throw new ConflictException("review_limit");
      const id = randomUUID(),
        now = Date.now(),
        expires = now + 60000;
      await m.query(
        "UPDATE assistant_confirmation SET expires=0,manifest='{}'::jsonb WHERE owner=$1 AND conversation=$2 AND receipt IS NULL",
        [currentUserId(), conversation],
      );
      await m.query(
        "INSERT INTO assistant_confirmation(id,owner,fixture,conversation,draft,revision,action,fingerprint,manifest,expires,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
        [
          id,
          currentUserId(),
          fixture.id,
          conversation,
          row.draftId,
          revision,
          action,
          manifest.fingerprint,
          JSON.stringify(manifest),
          expires,
          now,
        ],
      );
      await this.fixtures.required(m);
      return {
        confirmationId: id,
        fingerprint: manifest.fingerprint,
        revision,
        expiresAt: expires,
        action,
        season: manifest.season.name,
        customer: manifest.customer.name,
        lines: manifest.lines.map(
          ({
            product,
            supplier,
            grade,
            cartons,
            unitsPerCarton,
            unitPrice,
            total,
          }) => ({
            product,
            supplier,
            grade,
            cartons,
            unitsPerCarton,
            unitPrice,
            total,
          }),
        ),
        total: manifest.total,
      };
    });
  }
  async recover(conversation: number) {
    return this.tx(conversation, async (m) => {
      await this.fixtures.find(m);
      const receipt = await this.saved(m, conversation);
      if (receipt) return { receipt };
      await this.proposal(m, conversation);
      await m.query(
        "UPDATE assistant_confirmation SET expires=0,manifest='{}'::jsonb WHERE owner=$1 AND conversation=$2 AND receipt IS NULL",
        [currentUserId(), conversation],
      );
      return {};
    });
  }
  async commit(
    conversation: number,
    id: string,
    proof: string,
  ): Promise<ProposalSaveReceipt> {
    return this.tx(conversation, async (m) => {
      const fixture = await this.fixtures.find(m),
        owner = currentUserId();
      const [c] = await m.query(
        "SELECT * FROM assistant_confirmation WHERE id=$1 AND owner=$2 AND conversation=$3 AND fixture=$4 FOR UPDATE",
        [id, owner, conversation, fixture.id],
      );
      if (!c || c.fingerprint !== proof)
        throw new ConflictException("invalid_confirmation");
      const existing = await this.saved(m, conversation);
      if (c.receipt && existing && c.receipt === existing.id) return existing;
      await assertNoActionReceipt(m, owner, conversation);
      await proposalSaveFence(m, owner);
      await this.fixtures.required(m);
      await this.proposal(m, conversation);
      if (existing || Number(c.expires) <= Date.now())
        throw new ConflictException("expired_or_saved");
      const manifest = c.manifest as PreflightManifest;
      const preflight = new ProposalPreflight(
        this.ds,
        fixture.binding.packs,
        3,
      );
      for (const [table, ids] of [
        ["season", [manifest.season.id]],
        ["customer", [manifest.customer.id]],
        ["product", manifest.lines.map((l) => l.productId)],
        ["supplier", manifest.lines.map((l) => l.supplierId)],
      ] as const)
        await m.query(
          `SELECT id FROM ${table} WHERE id=ANY($1) ORDER BY id FOR SHARE`,
          [[...new Set(ids)].sort((a, b) => a - b)],
        );
      const boxIds = manifest.lines
        .flatMap((l) => l.boxIds)
        .sort((a, b) => a - b);
      await m.query(
        "SELECT id FROM box WHERE id=ANY($1) ORDER BY id FOR UPDATE",
        [boxIds],
      );
      await m.query(
        'SELECT id FROM goods_receipt WHERE id IN (SELECT "goodsReceiptId" FROM box WHERE id=ANY($1)) ORDER BY id FOR SHARE',
        [boxIds],
      );
      const current = await preflight.inspectInTransaction(
        m,
        manifest.conversationId,
        manifest.revision,
        manifest.choice,
      );
      if (current.fingerprint !== manifest.fingerprint)
        throw new Error("stale_confirmation");
      const saved = await new SaleService(
        new SaleDal(this.ds, this.ds.getRepository(SaleEntity)),
      ).createInTransaction(new SaleTx(m), {
        seasonId: manifest.season.id,
        customerId: manifest.customer.id,
        mode: manifest.choice.mode,
        status: manifest.choice.status,
        lines: manifest.lines.flatMap((line) =>
          line.boxIds.map((boxId) => ({
            boxId,
            overridePrice: line.unitPrice,
          })),
        ),
      });

      await this.fixtures.required(m);
      if (Number(c.expires) <= Date.now())
        throw new ConflictException("expired_confirmation");
      const receipt: ProposalSaveReceipt = {
        id: saved.transactionId,
        action: manifest.choice.status,
        total: manifest.total,
        seasonId: manifest.season.id,
      };
      await m.query(
        "INSERT INTO assistant_receipt(id,owner,fixture,conversation,draft,revision,confirmation,fingerprint,action,result,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
        [
          receipt.id,
          owner,
          fixture.id,
          conversation,
          manifest.draftId,
          manifest.revision,
          id,
          proof,
          receipt.action,
          JSON.stringify(receipt),
          Date.now(),
        ],
      );
      await m.query(
        "UPDATE assistant_confirmation SET receipt=$1,manifest='{}'::jsonb WHERE id=$2",
        [receipt.id, id],
      );
      return receipt;
    });
  }
  async target(conversation: number): Promise<ProposalSaveTarget> {
    return this.tx(conversation, async (m) => {
      await this.fixtures.find(m);
      const receipt = await this.saved(m, conversation);
      if (!receipt) throw new NotFoundException();
      const rows = await m.find(SaleEntity, {
        where: { userId: currentUserId(), transactionId: receipt.id },
        order: { id: "ASC" },
      });
      if (
        rows.length &&
        rows.every((r) => !r.pickedUp && ["draft", "active"].includes(r.status))
      )
        return {
          receipt,
          state: "editable",
          saleId: rows[0].id,
          seasonId: rows[0].seasonId,
        };
      const cancelled = await m.exists(CancelledOrderEntity, {
        where: { userId: currentUserId(), transactionId: receipt.id },
      });
      return { receipt, state: cancelled ? "cancelled" : "unavailable" };
    });
  }
}

