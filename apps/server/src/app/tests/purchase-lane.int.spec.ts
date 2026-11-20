/**
 * Supplier/purchase lane services - end-to-end on embedded Postgres: real
 * migrations, real request-path services (no Nest boot, direct instantiation),
 * deterministic fake interpreter. Proves the full lane lifecycle: create ->
 * chat turns -> review snapshot -> idempotent replay -> explicit confirm ->
 * atomic commit -> recovery - plus the supplier lane's review-only flow.
 * Hermetic per run: own conversation ids, per-run message keys, and cleanup
 * of exactly this run's rows.
 */
import { randomUUID } from "node:crypto";
import { DataSource } from "typeorm";
import { PurchaseStatus } from "@seasonal-manager/shared-types";
import { buildDataSourceOptions } from "../database/data-source";
import {
  PurchaseEntity,
  PurchaseLineEntity,
  SeasonEntity,
  ProductCategoryEntity,
} from "../entities/entities";
import { runAsUser } from "../Shared/Tenant/Tenant.helpers";
import { seedFixtures } from "./fixtures";
import { SupplierProposalService } from "../Assistant/Service/SupplierProposal.service";
import { PurchaseProposalService } from "../Assistant/Service/PurchaseProposal.service";

jest.setTimeout(120000);

// Run with: node apps/server/src/app/tests/browser/run-purchase-commit-local.mjs
// (or any launcher exporting DATABASE_URL to an embedded Postgres).
const url = process.env["DATABASE_URL"];
const OWNER = 1;
// Per-run unique suffix: fixture names must never collide with rows that
// already exist in a reused/shared database (duplicate_name blocks review).
const RUN = Date.now().toString(36);
let ds: DataSource;
const conversationIds: number[] = [];
const purchaseIds: number[] = [];

beforeAll(async () => {
  ds = new DataSource(buildDataSourceOptions({ ...process.env }));
  await ds.initialize();
  await runAsUser(OWNER, () => seedFixtures(ds, OWNER));
});

afterAll(async () => {
  if (!ds?.isInitialized) return;
  try {
    await ds.transaction((m) =>
      runAsUser(OWNER, async () => {
        if (purchaseIds.length) {
          await m.query(`DELETE FROM purchase_line WHERE "purchaseId" = ANY($1)`, [purchaseIds]);
          await m.query(`DELETE FROM purchase WHERE id = ANY($1)`, [purchaseIds]);
        }
        if (conversationIds.length) {
          await m.query(`DELETE FROM assistant_message WHERE "conversationId" = ANY($1)`, [conversationIds]);
          await m.query(`DELETE FROM assistant_conversation WHERE id = ANY($1) AND "userId" = $2`, [conversationIds, OWNER]);
        }
      }),
    );
  } finally {
    await ds.destroy();
  }
});

(url ? describe : describe.skip)("chat lane services (embedded PG, real migrations)", () => {
  it("מסלול רכישה מלא: יצירה, תור צ׳אט, שידור חוזר, אישור סופי אטומי והתאוששות", async () => {
    const service = new PurchaseProposalService(ds);
    const conversation = await runAsUser(OWNER, () => service.create());
    conversationIds.push(conversation.id);
    expect(conversation.kind).toBe("purchase_proposal");

    const [cat] = await ds.getRepository(ProductCategoryEntity).find();
    const [season] = await ds.getRepository(SeasonEntity).find({ where: { categoryId: cat.id } });
    const key = randomUUID();
    // Seeded fixture supplier (seedFixtures): resolution against the real
    // catalog is part of this test, so the name must stay the seeded one.
    const content = `עונה: ${season.name}\nספק: משה כהן - מושב\nסוג: רגיל\nשורה: מצה שמורה | 10 | 20 | מחיר 3.5`;
    const snap = await runAsUser(OWNER, () =>
      service.send(conversation.id, { content, clientMessageId: key, expectedRevision: 0 }),
    );
    expect(snap.preview.revision).toBe(1);
    expect(snap.preview.readyForReview).toBe(true);
    expect(snap.preview.saved).toBe(false);
    expect(snap.preview.totalCents).toBe(70000);
    expect(snap.receipt).toBeNull();
    expect(snap.messages).toHaveLength(3); // opening + user + assistant

    // Idempotent replay of the same turn returns the same snapshot, no extra messages.
    const replay = await runAsUser(OWNER, () =>
      service.send(conversation.id, { content, clientMessageId: key, expectedRevision: 0 }),
    );
    expect(replay.preview.revision).toBe(1);
    expect(replay.messages).toHaveLength(3);

    // Stale revision is rejected without a state change.
    await expect(
      runAsUser(OWNER, () =>
        service.send(conversation.id, { content: "סוג: קונסיגנציה 25", clientMessageId: randomUUID(), expectedRevision: 0 }),
      ),
    ).rejects.toMatchObject({ response: expect.objectContaining({ code: "purchase_proposal_stale" }) });

    // Explicit confirmation with the reviewer's status choice commits
    // atomically: draft purchase + line + receipt pinned to that choice.
    const { receipt } = await runAsUser(OWNER, () => service.confirm(conversation.id, "draft"));
    purchaseIds.push(receipt.purchaseId);
    expect(receipt.totalCents).toBe(70000);
    expect(receipt.status).toBe(PurchaseStatus.Draft);
    const purchase = await ds.getRepository(PurchaseEntity).findOneByOrFail({ id: receipt.purchaseId });
    expect(purchase.status).toBe(PurchaseStatus.Draft);
    expect(purchase.activatedAt ?? null).toBeNull();
    const lines = await ds.getRepository(PurchaseLineEntity).findBy({ purchaseId: purchase.id });
    expect(lines).toHaveLength(1);
    expect(Number(lines[0].unitCost)).toBeCloseTo(3.5, 6);

    // Retried confirmation replays the same receipt; nothing duplicates.
    const again = await runAsUser(OWNER, () => service.confirm(conversation.id, "draft"));
    expect(again.receipt).toEqual(receipt);
    const recovered = await runAsUser(OWNER, () => service.recover(conversation.id));
    expect(recovered).toEqual({ receipt });

    // After save: the snapshot reports saved, and chat turns are closed.
    const after = await runAsUser(OWNER, () => service.read(conversation.id));
    expect(after.preview.saved).toBe(true);
    expect(after.receipt).toEqual(receipt);
    await expect(
      runAsUser(OWNER, () =>
        service.send(conversation.id, { content: "שורה: לולב | 1 | 1 | מחיר 1", clientMessageId: randomUUID(), expectedRevision: 1 }),
      ),
    ).rejects.toMatchObject({ response: expect.objectContaining({ message: "purchase_already_saved" }) });

    // The other reviewed choice persists פעילה exactly like the regular form:
    // status Active with the activation timestamp stamped at save.
    const active = await runAsUser(OWNER, () => service.create());
    conversationIds.push(active.id);
    await runAsUser(OWNER, () =>
      service.send(active.id, { content, clientMessageId: randomUUID(), expectedRevision: 0 }),
    );
    const activeRes = await runAsUser(OWNER, () => service.confirm(active.id, "active"));
    purchaseIds.push(activeRes.receipt.purchaseId);
    expect(activeRes.receipt.status).toBe(PurchaseStatus.Active);
    const activePurchase = await ds
      .getRepository(PurchaseEntity)
      .findOneByOrFail({ id: activeRes.receipt.purchaseId });
    expect(activePurchase.status).toBe(PurchaseStatus.Active);
    expect(activePurchase.activatedAt).toEqual(expect.any(Number));
  });

  it("מסלול ספק: הצעה לבדיקה בלבד, בלי שמירת ספק מהצ׳אט", async () => {
    const service = new SupplierProposalService(ds);
    const conversation = await runAsUser(OWNER, () => service.create());
    conversationIds.push(conversation.id);
    expect(conversation.kind).toBe("supplier_proposal");

    const supplierName = `דוד לוי ${RUN}`;
    const suppliersBefore = await ds.query(`SELECT count(*)::integer AS n FROM supplier`);
    await runAsUser(OWNER, () =>
      service.send(conversation.id, {
        content: `שם: ${supplierName}`,
        clientMessageId: randomUUID(),
        expectedRevision: 0,
      }),
    );
    const snap = await runAsUser(OWNER, () =>
      service.send(conversation.id, {
        content: "טלפון: 050-1234567",
        clientMessageId: randomUUID(),
        expectedRevision: 1,
      }),
    );
    expect(snap.preview.revision).toBe(2);
    expect(snap.preview.readyForReview).toBe(true);
    expect(snap.preview.fields).toEqual({ name: supplierName, phone: "050-1234567" });
    expect(snap.preview.saved).toBe(false);
    // Review-only: no supplier row was created by the chat.
    const suppliersAfter = await ds.query(`SELECT count(*)::integer AS n FROM supplier`);
    expect(suppliersAfter[0].n).toBe(suppliersBefore[0].n);

    // Explicit cancel closes the proposal; nothing is saved.
    const cancelled = await runAsUser(OWNER, () =>
      service.send(conversation.id, {
        content: "בטל את הספק",
        clientMessageId: randomUUID(),
        expectedRevision: 2,
      }),
    );
    expect(cancelled.preview.issues).toContain("cancelled");
  });
});
