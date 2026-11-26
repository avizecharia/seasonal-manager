import {AddAssistantTypedCampaign1764100003000} from './1764100003000-AddAssistantTypedCampaign';
import {AddAssistantStrictCampaign1764100002000} from './1764100002000-AddAssistantStrictCampaign';
import {AddAssistantFinal18Qa1764100001000} from './1764100001000-AddAssistantFinal18Qa';
import { AddAssistantActions1764100000000 } from './1764100000000-AddAssistantActions';
import { HardenCustomerConfirmation1763800001000 } from './1763800001000-HardenCustomerConfirmation';
import { AddCustomerConfirmation1763800000000 } from './1763800000000-AddCustomerConfirmation';
import { AddProfileName1763900000000 } from './1763900000000-AddProfileName';
import { AddChatSupplierPurchaseProposals1763900001000 } from './1763900001000-AddChatSupplierPurchaseProposals';
import { AddBoxPricingAndAlertThreshold1764000000000 } from './1764000000000-AddBoxPricingAndAlertThreshold';
import { DataSourceOptions } from 'typeorm';
import { TenantSubscriber } from '../Shared/Tenant/Tenant.subscriber';
import { ALL_ENTITIES } from '../entities/entities';
import { InitialSchema1731340800000 } from './1731340800000-InitialSchema';

import { ProductBelongsToSupplier1731427200000 } from './1731427200000-ProductBelongsToSupplier';
import { AddBoxClosedAs1731614400000 } from './1731614400000-AddBoxClosedAs';
import { AddProductMoisture1731607200000 } from './1731607200000-AddProductMoisture';
import { AddPaymentRedeemedAt1731600000000 } from './1731600000000-AddPaymentRedeemedAt';
import { AddUsers1731700000000 } from './1731700000000-AddUsers';
import { AddPaymentMethod1731710000000 } from './1731710000000-AddPaymentMethod';
import { AddCustomerType1731720000000 } from './1731720000000-AddCustomerType';
import { AddContactEmail1731800000000 } from './1731800000000-AddContactEmail';
import { AddSaleStatus1731900000000 } from './1731900000000-AddSaleStatus';
import { AddProductCarryOver1732000000000 } from './1732000000000-AddProductCarryOver';
import { AddPurchase1732100000000 } from './1732100000000-AddPurchase';
import { AddPurchaseLines1732200000000 } from './1732200000000-AddPurchaseLines';
import { PerLineUnitCost1732300000000 } from './1732300000000-PerLineUnitCost';
import { ProductPricing1732400000000 } from './1732400000000-ProductPricing';
import { CreateExpense1731513600000 } from './1731513600000-CreateExpense';
import { ArchiveAndNotes1763028000000 } from './1763028000000-ArchiveAndNotes';
import { AddPurchaseLineRemainderClosedAt1763114400000 } from './1763114400000-AddPurchaseLineRemainderClosedAt';

import { PaymentSeason1763310000000 } from './1763310000000-PaymentSeason';

import { TransactionIdentity1763310001000 } from './1763310001000-TransactionIdentity';
import { CancellationHistory1763310002000 } from './1763310002000-CancellationHistory';
import { AddAuthControl1763400001000 } from './1763400001000-AddAuthControl';
import { NumericEpochDates1763500000000 } from './1763500000000-NumericEpochDates';
import { AddAssistantShell1763500002000 } from './1763500002000-AddAssistantShell';
import { AddAssistantTokenLedger1763500003000 } from './1763500003000-AddAssistantTokenLedger';
import { AddAssistantProviderContent1763500004000 } from './1763500004000-AddAssistantProviderContent';
import { AddUserRoles1763600000000 } from './1763600000000-AddUserRoles';
import { AddChatOrderProposal1763600001000 } from './1763600001000-AddChatOrderProposal';
import { AddProposalConfirmation1763600002000 } from './1763600002000-AddProposalConfirmation';
import { AddCustomerProposal1763600003000 } from './1763600003000-AddCustomerProposal';
import { AllowNegativeRegularSalePrice1763700000000 } from './1763700000000-AllowNegativeRegularSalePrice';
export const MIGRATIONS = [InitialSchema1731340800000, ProductBelongsToSupplier1731427200000, CreateExpense1731513600000, AddPaymentRedeemedAt1731600000000, AddProductMoisture1731607200000, AddBoxClosedAs1731614400000, AddUsers1731700000000, AddPaymentMethod1731710000000, AddCustomerType1731720000000, AddContactEmail1731800000000, AddSaleStatus1731900000000, AddProductCarryOver1732000000000, AddPurchase1732100000000, AddPurchaseLines1732200000000, PerLineUnitCost1732300000000, ProductPricing1732400000000, ArchiveAndNotes1763028000000, AddPurchaseLineRemainderClosedAt1763114400000, PaymentSeason1763310000000, TransactionIdentity1763310001000, CancellationHistory1763310002000, AddAuthControl1763400001000, NumericEpochDates1763500000000, AddAssistantShell1763500002000, AddAssistantTokenLedger1763500003000, AddAssistantProviderContent1763500004000, AddUserRoles1763600000000, AddChatOrderProposal1763600001000, AddProposalConfirmation1763600002000, AddCustomerProposal1763600003000, AllowNegativeRegularSalePrice1763700000000, AddCustomerConfirmation1763800000000, HardenCustomerConfirmation1763800001000, AddProfileName1763900000000, AddChatSupplierPurchaseProposals1763900001000, AddBoxPricingAndAlertThreshold1764000000000, AddAssistantActions1764100000000,AddAssistantFinal18Qa1764100001000,AddAssistantStrictCampaign1764100002000,AddAssistantTypedCampaign1764100003000];

export function buildDataSourceOptions(env: NodeJS.ProcessEnv = process.env): DataSourceOptions {
  const common = { type: 'postgres' as const, entities: ALL_ENTITIES, migrations: MIGRATIONS, subscribers: [TenantSubscriber], migrationsRun: true, synchronize: false };
  if (env['DATABASE_URL']) {
    const ssl = env['DB_SSL'] === 'false' ? false : /sslmode=require|neon\.tech/.test(env['DATABASE_URL']) ? { rejectUnauthorized: true } : false;
    return { ...common, url: env['DATABASE_URL'], ssl, extra: env['DB_SCHEMA'] ? { options: `-c search_path=${env['DB_SCHEMA']}` } : undefined };
  }
  if (!env['DB_HOST']) {
    throw new Error('חסרה הגדרת מסד נתונים: הגדירו DATABASE_URL או DB_HOST (ראו README)');
  }
  return {
    ...common,
    host: env['DB_HOST'],
    port: Number(env['DB_PORT'] ?? 5432),
    username: env['DB_USER'],
    password: env['DB_PASSWORD'],
    database: env['DB_NAME'] ?? 'seasonal',
    extra: env['DB_SCHEMA'] ? { options: `-c search_path=${env['DB_SCHEMA']}` } : undefined,
  };
}
