import {MigrationInterface,QueryRunner} from 'typeorm';
import {FINAL18_QA_DDL} from '../Assistant/Helpers/Assistant.final18-qa';
export class AddAssistantFinal18Qa1764100001000 implements MigrationInterface{async up(q:QueryRunner){await q.query(FINAL18_QA_DDL);}async down(q:QueryRunner){await q.query('DROP INDEX assistant_final18_payload_once;ALTER TABLE assistant_token_ledger DROP COLUMN qa_payload_sha256,DROP COLUMN qa_allowance_id;DROP TABLE assistant_final18_qa_allowance;DROP FUNCTION assistant_final18_qa_immutable()');}}
