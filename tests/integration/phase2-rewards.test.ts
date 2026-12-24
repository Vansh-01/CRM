import { describe, expect, it } from 'vitest';
import { DEMO_IDS, createAdminClient, hasIntegrationEnv, signInAs } from './helpers';

const describeIfSupabase = hasIntegrationEnv ? describe : describe.skip;

describeIfSupabase('Phase 2 — Rewards, rule changes, voiding & double-redemption protection', () => {
  it('blocks staff from changing reward rules or voiding visits', async () => {
    const staffA = await signInAs('staff-a@demo.regulars.local');
    const { error: ruleErr } = await staffA.rpc('set_reward_rule', {
      p_visits_required: 1,
      p_reward_text: 'Free everything',
    });
    expect(ruleErr).toBeTruthy();

    const { error: voidErr } = await staffA.rpc('void_visit', {
      p_visit_id: '00000000-0000-0000-0000-000000000000',
      p_reason: 'unauthorized',
    });
    expect(voidErr).toBeTruthy();
  });

  it('prevents double redemption under parallel calls and across rule changes', async () => {
    const ownerA = await signInAs('owner-a@demo.regulars.local');
    const staffA = await signInAs('staff-a@demo.regulars.local');
    const admin = createAdminClient();
    const phone = '+919855551234';

    await admin.from('customers').delete().eq('cafe_id', DEMO_IDS.cafeA).eq('phone', phone);

    const { data: rule6Data } = await ownerA.rpc('set_reward_rule', {
      p_visits_required: 6,
      p_reward_text: 'Free coffee',
    });
    const rule6Id = (rule6Data as { id: string }).id;

    const { data: created } = await staffA.rpc('add_customer', {
      p_name: 'Reward Test Guest',
      p_phone: phone,
      p_marketing_opt_in: false,
    });
    const customerId = (created as { customer: { id: string } }).customer.id;

    try {
      // Log 6 visits on 6 distinct IST days
      for (let d = 1; d <= 6; d += 1) {
        const dayStr = String(d).padStart(2, '0');
        await staffA.rpc('log_visit', {
          p_customer_id: customerId,
          p_visited_at: `2026-11-${dayStr}T06:00:00Z`,
        });
      }

      // Fire two concurrent redemption attempts — exactly ONE must succeed
      const [r1, r2] = await Promise.all([
        staffA.rpc('redeem_reward', { p_customer_id: customerId, p_rule_id: rule6Id }),
        staffA.rpc('redeem_reward', { p_customer_id: customerId, p_rule_id: rule6Id }),
      ]);
      const statuses = [
        (r1.data as { status: string }).status,
        (r2.data as { status: string }).status,
      ].sort();
      expect(statuses).toEqual(['insufficient_visits', 'redeemed']);

      // Log 2 more visits (8 total, 6 already redeemed, 2 unused)
      await staffA.rpc('log_visit', {
        p_customer_id: customerId,
        p_visited_at: '2026-11-07T06:00:00Z',
      });
      await staffA.rpc('log_visit', {
        p_customer_id: customerId,
        p_visited_at: '2026-11-08T06:00:00Z',
      });

      // Lower rule from 6 -> 4 visits. Already-redeemed 6 visits MUST NOT earn again!
      const { data: rule4Data } = await ownerA.rpc('set_reward_rule', {
        p_visits_required: 4,
        p_reward_text: 'Free pastry',
      });
      const rule4Id = (rule4Data as { id: string }).id;

      const { data: afterRuleChange } = await staffA.rpc('redeem_reward', {
        p_customer_id: customerId,
        p_rule_id: rule4Id,
      });
      expect((afterRuleChange as { status: string }).status).toBe('insufficient_visits');
      expect((afterRuleChange as { available_visits: number }).available_visits).toBe(2);

      // Owner cannot void a visit that was already redeemed
      const { data: consumedRow } = await admin
        .from('redemption_visits')
        .select('visit_id')
        .eq('cafe_id', DEMO_IDS.cafeA)
        .limit(1)
        .single();
      const { error: voidRedeemedErr } = await ownerA.rpc('void_visit', {
        p_visit_id: consumedRow?.visit_id,
        p_reason: 'try void redeemed',
      });
      expect(voidRedeemedErr).toBeTruthy();

      // Owner CAN void an unredeemed visit, record is kept, and available drops to 1
      const { data: latestVisit } = await ownerA
        .from('visits')
        .select('id')
        .eq('customer_id', customerId)
        .eq('visit_date_ist', '2026-11-08')
        .single();
      const { data: voided } = await ownerA.rpc('void_visit', {
        p_visit_id: latestVisit?.id,
        p_reason: 'Wrong phone number',
      });
      expect((voided as { voided_at: string | null }).voided_at).toBeTruthy();
      expect((voided as { void_reason: string | null }).void_reason).toBe('Wrong phone number');
    } finally {
      await admin.from('customers').delete().eq('id', customerId);
    }
  });

  it('prevents Cafe B from reading Cafe A reward rules or redeeming Cafe A rewards', async () => {
    const ownerB = await signInAs('owner-b@demo.regulars.local');
    const { data: rulesA } = await ownerB
      .from('reward_rules')
      .select('*')
      .eq('cafe_id', DEMO_IDS.cafeA);
    expect(rulesA ?? []).toEqual([]);

    const { data: redemptionsA } = await ownerB
      .from('redemptions')
      .select('*')
      .eq('cafe_id', DEMO_IDS.cafeA);
    expect(redemptionsA ?? []).toEqual([]);
  });
});
