import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateExpense1731513600000 implements MigrationInterface {
  name = 'CreateExpense1731513600000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "expense" (
      "id" SERIAL PRIMARY KEY,
      "seasonId" int NOT NULL REFERENCES "season"("id"),
      "description" varchar NOT NULL,
      "amount" numeric(10,2) NOT NULL,
      "spentAt" date NOT NULL,
      "carriedFromId" int REFERENCES "expense"("id"))`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE "expense"`);
  }
}
