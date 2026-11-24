import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dispatchBusinessDataChanged } from '../../Helpers/Shared/BusinessData.helpers';
import { useCustomers, useCustomerAccount } from '../Customer/Customer.controll';
import { useOrders } from '../Sale/Sale.controll';
import { usePurchases } from '../Purchase/Purchase.controll';
import { useInventory, useAvailability } from '../Inventory/Inventory.controll';
import { useSummary, useSummaryBreakdown } from '../Summary/Summary.controll';

vi.mock('../../Services/Customer/Customer.servise', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../Services/Customer/Customer.servise')>()),
  fetchCustomers: vi.fn(async () => []),
  fetchCustomerAccount: vi.fn(async () => null),
}));
vi.mock('../../Services/Sale/Sale.servise', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../Services/Sale/Sale.servise')>()),
  fetchOrderGroups: vi.fn(async () => []),
  fetchCustomers: vi.fn(async () => []),
}));
vi.mock('../../Services/Purchase/Purchase.servise', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../Services/Purchase/Purchase.servise')>()),
  fetchPurchaseRecords: vi.fn(async () => []),
  fetchSuppliers: vi.fn(async () => []),
  fetchProducts: vi.fn(async () => []),
}));

vi.mock('../../Services/Inventory/Inventory.servise', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../Services/Inventory/Inventory.servise')>()),
  fetchInventory: vi.fn(async () => []),
  fetchAvailability: vi.fn(async () => []),
}));
vi.mock('../../Services/Summary/Summary.servise', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../Services/Summary/Summary.servise')>()),
  fetchSummary: vi.fn(async () => null),
  fetchSummaryBreakdown: vi.fn(async () => null),
}));

import { fetchCustomers, fetchCustomerAccount } from '../../Services/Customer/Customer.servise';
import { fetchOrderGroups } from '../../Services/Sale/Sale.servise';
import { fetchPurchaseRecords } from '../../Services/Purchase/Purchase.servise';
import { fetchInventory, fetchAvailability } from '../../Services/Inventory/Inventory.servise';
import { fetchSummary, fetchSummaryBreakdown } from '../../Services/Summary/Summary.servise';

function CustomersProbe() {
  useCustomers();
  return null;
}
function AccountProbe() {
  useCustomerAccount(7, 10);
  return null;
}
function OrdersProbe({ seasonId }: { seasonId: number }) {
  useOrders(seasonId);
  return null;
}
function PurchasesProbe() {
  usePurchases(10);
  return null;
}
function InventoryProbe({ seasonId }: { seasonId: number }) {
  useInventory(seasonId);
  useAvailability(seasonId);
  return null;
}
function SummaryProbe({ seasonId }: { seasonId: number }) {
  useSummary(seasonId);
  useSummaryBreakdown(seasonId);
  return null;
}

const fire = (change: Parameters<typeof dispatchBusinessDataChanged>[0]) =>
  act(() => {
    dispatchBusinessDataChanged(change);
  });

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe('list hooks refresh on committed chat saves', () => {
  it('useCustomers refetches on customer saves and any order save (balances are all-seasons), ignores purchases', async () => {
    render(<CustomersProbe />);
    await waitFor(() => expect(vi.mocked(fetchCustomers)).toHaveBeenCalledTimes(1));
    fire({ domain: 'purchase', seasonId: 10 });
    expect(vi.mocked(fetchCustomers)).toHaveBeenCalledTimes(1);
    fire({ domain: 'order', seasonId: 9 });
    await waitFor(() => expect(vi.mocked(fetchCustomers)).toHaveBeenCalledTimes(2));
    fire({ domain: 'customer', seasonId: null });
    await waitFor(() => expect(vi.mocked(fetchCustomers)).toHaveBeenCalledTimes(3));
  });

  it('useCustomerAccount refetches on any order save (its balance aggregates all seasons) and on customer saves', async () => {
    render(<AccountProbe />);
    await waitFor(() => expect(vi.mocked(fetchCustomerAccount)).toHaveBeenCalledTimes(1));
    fire({ domain: 'purchase', seasonId: 10 });
    expect(vi.mocked(fetchCustomerAccount)).toHaveBeenCalledTimes(1);
    fire({ domain: 'order', seasonId: 9 });
    await waitFor(() => expect(vi.mocked(fetchCustomerAccount)).toHaveBeenCalledTimes(2));
    fire({ domain: 'order', seasonId: 10 });
    await waitFor(() => expect(vi.mocked(fetchCustomerAccount)).toHaveBeenCalledTimes(3));
    fire({ domain: 'customer', seasonId: null });
    await waitFor(() => expect(vi.mocked(fetchCustomerAccount)).toHaveBeenCalledTimes(4));
  });

  it('useOrders refetches on an order save in its season (never another) and on a customer rename', async () => {
    render(<OrdersProbe seasonId={10} />);
    await waitFor(() => expect(vi.mocked(fetchOrderGroups)).toHaveBeenCalledTimes(1));
    fire({ domain: 'order', seasonId: 9 });
    expect(vi.mocked(fetchOrderGroups)).toHaveBeenCalledTimes(1);
    fire({ domain: 'order', seasonId: 10 });
    await waitFor(() => expect(vi.mocked(fetchOrderGroups)).toHaveBeenCalledTimes(2));
    fire({ domain: 'customer', seasonId: null });
    await waitFor(() => expect(vi.mocked(fetchOrderGroups)).toHaveBeenCalledTimes(3));
  });

  it('usePurchases refetches on a purchase save in its season', async () => {
    render(<PurchasesProbe />);
    await waitFor(() => expect(vi.mocked(fetchPurchaseRecords)).toHaveBeenCalledTimes(1));
    fire({ domain: 'purchase', seasonId: 9 });
    fire({ domain: 'order', seasonId: 10 });
    expect(vi.mocked(fetchPurchaseRecords)).toHaveBeenCalledTimes(1);
    fire({ domain: 'purchase', seasonId: 10 });
    await waitFor(() => expect(vi.mocked(fetchPurchaseRecords)).toHaveBeenCalledTimes(2));
  });

  it('an unpinned legacy event refetches each mounted query with its own scope', async () => {
    render(<OrdersProbe seasonId={10} />);
    render(<AccountProbe />);
    await waitFor(() => expect(vi.mocked(fetchOrderGroups)).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(vi.mocked(fetchCustomerAccount)).toHaveBeenCalledTimes(1));
    fire({ domain: 'order', seasonId: null });
    await waitFor(() => expect(vi.mocked(fetchOrderGroups)).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(vi.mocked(fetchCustomerAccount)).toHaveBeenCalledTimes(2));
    expect(vi.mocked(fetchOrderGroups)).toHaveBeenLastCalledWith(10);
    expect(vi.mocked(fetchCustomerAccount)).toHaveBeenLastCalledWith(7, 10);
  });

  it('useInventory and useAvailability refetch only on an ACTIVE order save in their season', async () => {
    render(<InventoryProbe seasonId={10} />);
    await waitFor(() => expect(vi.mocked(fetchInventory)).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(vi.mocked(fetchAvailability)).toHaveBeenCalledTimes(1));
    fire({ domain: 'order', seasonId: 10, status: 'draft' });
    fire({ domain: 'order', seasonId: 9, status: 'active' });
    expect(vi.mocked(fetchInventory)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(fetchAvailability)).toHaveBeenCalledTimes(1);
    fire({ domain: 'order', seasonId: 10, status: 'active' });
    await waitFor(() => expect(vi.mocked(fetchInventory)).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(vi.mocked(fetchAvailability)).toHaveBeenCalledTimes(2));
    fire({ domain: 'order', seasonId: 10 });
    await waitFor(() => expect(vi.mocked(fetchInventory)).toHaveBeenCalledTimes(3));
  });

  it('useInventory (not useAvailability) refetches on an ACTIVE purchase save in its season: latest purchase cost', async () => {
    render(<InventoryProbe seasonId={10} />);
    await waitFor(() => expect(vi.mocked(fetchInventory)).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(vi.mocked(fetchAvailability)).toHaveBeenCalledTimes(1));
    fire({ domain: 'purchase', seasonId: 10, status: 'draft' });
    fire({ domain: 'purchase', seasonId: 9, status: 'active' });
    expect(vi.mocked(fetchInventory)).toHaveBeenCalledTimes(1);
    fire({ domain: 'purchase', seasonId: 10, status: 'active' });
    await waitFor(() => expect(vi.mocked(fetchInventory)).toHaveBeenCalledTimes(2));
    expect(vi.mocked(fetchAvailability)).toHaveBeenCalledTimes(1);
  });

  it('useSummary and useSummaryBreakdown refetch only on an ACTIVE order save in their season', async () => {
    render(<SummaryProbe seasonId={10} />);
    await waitFor(() => expect(vi.mocked(fetchSummary)).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(vi.mocked(fetchSummaryBreakdown)).toHaveBeenCalledTimes(1));
    fire({ domain: 'order', seasonId: 10, status: 'draft' });
    fire({ domain: 'order', seasonId: 9, status: 'active' });
    fire({ domain: 'customer', seasonId: null });
    expect(vi.mocked(fetchSummary)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(fetchSummaryBreakdown)).toHaveBeenCalledTimes(1);
    fire({ domain: 'order', seasonId: 10, status: 'active' });
    await waitFor(() => expect(vi.mocked(fetchSummary)).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(vi.mocked(fetchSummaryBreakdown)).toHaveBeenCalledTimes(2));
  });

  it('a save does not refetch an unmounted list', async () => {
    const probe = render(<OrdersProbe seasonId={10} />);
    await waitFor(() => expect(vi.mocked(fetchOrderGroups)).toHaveBeenCalledTimes(1));
    probe.unmount();
    fire({ domain: 'order', seasonId: 10 });
    expect(vi.mocked(fetchOrderGroups)).toHaveBeenCalledTimes(1);
  });
});
