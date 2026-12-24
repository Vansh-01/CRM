import { describe, expect, it } from 'vitest';
import { DEMO_IDS, hasIntegrationEnv, signInAs } from './helpers';

const describeIfSupabase = hasIntegrationEnv ? describe : describe.skip;

describeIfSupabase('Phase 3 — CRM segments, notes/tags permissions & owner-only dashboard', () => {
  it('blocks staff from viewing dashboard analytics', async () => {
    const staffA = await signInAs('staff-a@demo.regulars.local');
    const { error } = await staffA.rpc('get_cafe_dashboard', { p_days: 30 });
    expect(error).toBeTruthy();
  });

  it('blocks staff from editing customer notes or tags', async () => {
    const staffA = await signInAs('staff-a@demo.regulars.local');
    const { data: updated } = await staffA
      .from('customers')
      .update({ notes: 'Unauthorized note', tags: ['hacked'] })
      .eq('id', DEMO_IDS.custA1)
      .select();
    expect(updated ?? []).toHaveLength(0);
  });

  it('blocks super admin from dashboard analytics and segmented customer lists', async () => {
    const admin = await signInAs('admin@demo.regulars.local');
    const { error: dashErr } = await admin.rpc('get_cafe_dashboard', { p_days: 30 });
    expect(dashErr).toBeTruthy();
    const { error: segErr } = await admin.rpc('list_customers_segmented', { p_segment: 'all' });
    expect(segErr).toBeTruthy();
  });

  it('isolates Cafe A and Cafe B in segmented lists and dashboard metrics', async () => {
    const ownerA = await signInAs('owner-a@demo.regulars.local');
    const ownerB = await signInAs('owner-b@demo.regulars.local');

    const { data: listA } = await ownerA.rpc('list_customers_segmented', { p_segment: 'all' });
    const rowsA = (listA ?? []) as Array<{ cafe_id: string }>;
    expect(rowsA.length).toBeGreaterThan(0);
    expect(rowsA.every((r) => r.cafe_id === DEMO_IDS.cafeA)).toBe(true);

    const { data: listB } = await ownerB.rpc('list_customers_segmented', { p_segment: 'all' });
    const rowsB = (listB ?? []) as Array<{ cafe_id: string }>;
    expect(rowsB.every((r) => r.cafe_id === DEMO_IDS.cafeB)).toBe(true);

    const { data: dashA, error: dashErr } = await ownerA.rpc('get_cafe_dashboard', { p_days: 30 });
    expect(dashErr).toBeNull();
    expect((dashA as { busiest_days: unknown[] }).busiest_days).toHaveLength(7);
    expect((dashA as { busiest_hours: unknown[] }).busiest_hours).toHaveLength(24);
  });
});
