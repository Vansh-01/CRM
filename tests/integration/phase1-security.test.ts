import { describe, expect, it } from 'vitest';
import {
  DEMO_IDS,
  SUPABASE_URL,
  createAdminClient,
  createAnonClient,
  hasIntegrationEnv,
  signInAs,
} from './helpers';

/**
 * Integration tests verifying Phase 1 security & business invariants against
 * a real Supabase Postgres database loaded with 0001_phase1_core.sql + seed.sql.
 *
 * Run with:
 *   SUPABASE_URL=... SUPABASE_ANON_KEY=... SUPABASE_SERVICE_ROLE_KEY=... npm run test:integration
 */
const describeIfSupabase = hasIntegrationEnv ? describe : describe.skip;

describeIfSupabase('Phase 1 — Tenant isolation, RBAC, IST visit cap & public signup', () => {
  it('blocks anon from reading customers or consents', async () => {
    const anon = createAnonClient();
    const { data: customers } = await anon.from('customers').select('*');
    const { data: consents } = await anon.from('consents').select('*');
    expect(customers ?? []).toHaveLength(0);
    expect(consents ?? []).toHaveLength(0);
  });

  it('prevents Cafe A (owner & staff) from reading or modifying Cafe B data', async () => {
    const ownerA = await signInAs('owner-a@demo.regulars.local');
    const staffA = await signInAs('staff-a@demo.regulars.local');

    // Reads return zero rows from Cafe B
    const { data: readB } = await ownerA.from('customers').select('*').eq('cafe_id', DEMO_IDS.cafeB);
    expect(readB).toEqual([]);

    const { data: staffReadB } = await staffA.from('customers').select('*').eq('cafe_id', DEMO_IDS.cafeB);
    expect(staffReadB).toEqual([]);

    // Cannot insert a customer into Cafe B
    const { error: insertErr } = await ownerA.from('customers').insert({
      cafe_id: DEMO_IDS.cafeB,
      name: 'Intruder',
      phone: '+919899999999',
    });
    expect(insertErr).toBeTruthy();

    // Cannot update Cafe B customer
    const { data: updatedB } = await ownerA
      .from('customers')
      .update({ name: 'Hacked' })
      .eq('id', DEMO_IDS.custB1)
      .select();
    expect(updatedB ?? []).toHaveLength(0);

    // Cannot log a visit for a Cafe B customer via RPC
    const { error: visitErr } = await ownerA.rpc('log_visit', {
      p_customer_id: DEMO_IDS.custB1,
    });
    expect(visitErr).toBeTruthy();
  });

  it('prevents staff from performing owner actions or escalating their own role', async () => {
    const staffA = await signInAs('staff-a@demo.regulars.local');

    // Cannot call owner-only list_cafe_team
    const { error: teamErr } = await staffA.rpc('list_cafe_team');
    expect(teamErr).toBeTruthy();

    // Cannot delete customers
    const { data: deleted } = await staffA
      .from('customers')
      .delete()
      .eq('id', DEMO_IDS.custA1)
      .select();
    expect(deleted ?? []).toHaveLength(0);

    // Cannot update cafe settings
    const { data: updatedCafe } = await staffA
      .from('cafes')
      .update({ name: 'Hijacked Cafe' })
      .eq('id', DEMO_IDS.cafeA)
      .select();
    expect(updatedCafe ?? []).toHaveLength(0);

    // Cannot escalate membership role
    await staffA
      .from('memberships')
      .update({ role: 'owner' })
      .eq('cafe_id', DEMO_IDS.cafeA);
    const { data: myMem } = await staffA.from('memberships').select('role').single();
    expect(myMem?.role).toBe('staff');
  });

  it('blocks owner from editing billing/status fields directly', async () => {
    const ownerA = await signInAs('owner-a@demo.regulars.local');
    const { error } = await ownerA
      .from('cafes')
      .update({ plan: 'starter', status: 'active', renews_at: '2099-01-01T00:00:00Z' })
      .eq('id', DEMO_IDS.cafeA);
    expect(error).toBeTruthy();
  });

  it('blocks super admin from reading customer PII tables', async () => {
    const admin = await signInAs('admin@demo.regulars.local');
    const { data: customers } = await admin.from('customers').select('*');
    const { data: visits } = await admin.from('visits').select('*');
    expect(customers ?? []).toHaveLength(0);
    expect(visits ?? []).toHaveLength(0);
  });

  it('counts at most one visit per customer per IST calendar day (incl. UTC midnight edge)', async () => {
    const staffA = await signInAs('staff-a@demo.regulars.local');
    const serviceAdmin = createAdminClient();

    // Create a clean test customer so demo visits don't collide
    const testPhone = '+919876543210';
    await serviceAdmin.from('customers').delete().eq('cafe_id', DEMO_IDS.cafeA).eq('phone', testPhone);
    const { data: created } = await staffA.rpc('add_customer', {
      p_name: 'IST Test Guest',
      p_phone: testPhone,
      p_marketing_opt_in: false,
    });
    const customerId = (created as { customer: { id: string } }).customer.id;

    try {
      // 2026-12-20T18:45:00Z === 2026-12-21 00:15 IST
      const { data: v1 } = await staffA.rpc('log_visit', {
        p_customer_id: customerId,
        p_visited_at: '2026-12-20T18:45:00Z',
      });
      expect((v1 as { status: string }).status).toBe('logged');

      // 2026-12-21T17:30:00Z === 2026-12-21 23:00 IST (same IST day!)
      const { data: v2 } = await staffA.rpc('log_visit', {
        p_customer_id: customerId,
        p_visited_at: '2026-12-21T17:30:00Z',
      });
      expect((v2 as { status: string }).status).toBe('already_counted');

      // 2026-12-21T18:35:00Z === 2026-12-22 00:05 IST (next IST day!)
      const { data: v3 } = await staffA.rpc('log_visit', {
        p_customer_id: customerId,
        p_visited_at: '2026-12-21T18:35:00Z',
      });
      expect((v3 as { status: string }).status).toBe('logged');

      const { count } = await serviceAdmin
        .from('visits')
        .select('id', { count: 'exact', head: true })
        .eq('customer_id', customerId)
        .is('voided_at', null);
      expect(count).toBe(2);
    } finally {
      await serviceAdmin.from('customers').delete().eq('id', customerId);
    }
  });

  it('returns identical public-signup response for new vs existing phone without overwriting', async () => {
    const endpoint = `${SUPABASE_URL.replace(/\/$/, '')}/functions/v1/public-signup`;
    const serviceAdmin = createAdminClient();
    const phone = '+919811112222';
    await serviceAdmin.from('customers').delete().eq('cafe_id', DEMO_IDS.cafeA).eq('phone', phone);

    try {
      const res1 = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: 'demo-hauz-khas-roast',
          name: 'Original Name',
          phone,
          marketing_opt_in: false,
        }),
      });
      const body1 = await res1.json();
      expect(res1.status).toBe(200);

      const res2 = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: 'demo-hauz-khas-roast',
          name: 'Attempted Overwrite',
          phone,
          marketing_opt_in: true,
        }),
      });
      const body2 = await res2.json();
      expect(res2.status).toBe(200);
      expect(body2).toEqual(body1);

      const { data: row } = await serviceAdmin
        .from('customers')
        .select('name')
        .eq('cafe_id', DEMO_IDS.cafeA)
        .eq('phone', phone)
        .single();
      expect(row?.name).toBe('Original Name');
    } finally {
      await serviceAdmin.from('customers').delete().eq('cafe_id', DEMO_IDS.cafeA).eq('phone', phone);
    }
  });
});
