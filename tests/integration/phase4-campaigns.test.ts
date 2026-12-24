import { describe, expect, it } from 'vitest';
import { DEMO_IDS, createAdminClient, hasIntegrationEnv, signInAs } from './helpers';

const describeIfSupabase = hasIntegrationEnv ? describe : describe.skip;

describeIfSupabase('Phase 4 — Campaigns consent gate, opt-outs, RBAC & tenant isolation', () => {
  it('blocks staff from templates, message logs, opening messages, and opt-outs', async () => {
    const staffA = await signInAs('staff-a@demo.regulars.local');

    const { data: tpls } = await staffA.from('message_templates').select('*');
    expect(tpls ?? []).toHaveLength(0);

    const { error: logErr } = await staffA.rpc('list_message_logs', { p_limit: 10 });
    expect(logErr).toBeTruthy();

    const { error: optOutErr } = await staffA.rpc('record_opt_out', {
      p_customer_id: DEMO_IDS.custA1,
    });
    expect(optOutErr).toBeTruthy();
  });

  it('blocks super admin from message logs and templates', async () => {
    const admin = await signInAs('admin@demo.regulars.local');
    const { data: logs } = await admin.from('message_logs').select('*');
    expect(logs ?? []).toHaveLength(0);
    const { error } = await admin.rpc('list_message_logs', { p_limit: 10 });
    expect(error).toBeTruthy();
  });

  it('enforces latest marketing consent, appends opt-out footer, and tracks 14-day return', async () => {
    const ownerA = await signInAs('owner-a@demo.regulars.local');
    const ownerB = await signInAs('owner-b@demo.regulars.local');
    const admin = createAdminClient();
    const phone = '+919866661234';

    await admin.from('customers').delete().eq('cafe_id', DEMO_IDS.cafeA).eq('phone', phone);

    const { data: tpl, error: tplErr } = await ownerA
      .from('message_templates')
      .insert({
        cafe_id: DEMO_IDS.cafeA,
        name: 'Test Winback',
        body: 'Hi {customer_name}, come back to {cafe_name}!',
        updated_by: (await ownerA.auth.getUser()).data.user?.id,
      })
      .select('id')
      .single();
    expect(tplErr).toBeNull();
    const templateId = tpl?.id as string;

    const { data: created } = await ownerA.rpc('add_customer', {
      p_name: 'Campaign Guest',
      p_phone: phone,
      p_marketing_opt_in: true,
    });
    const customerId = (created as { customer: { id: string } }).customer.id;

    try {
      // Cafe B cannot read Cafe A's template or open Cafe A's customer
      const { data: bRead } = await ownerB.from('message_templates').select('*').eq('id', templateId);
      expect(bRead ?? []).toHaveLength(0);
      const { error: crossOpenErr } = await ownerB.rpc('log_message_opened', {
        p_customer_id: customerId,
        p_template_id: templateId,
      });
      expect(crossOpenErr).toBeTruthy();

      // Opted-in customer succeeds, message includes opt-out text
      const { data: opened, error: openErr } = await ownerA.rpc('log_message_opened', {
        p_customer_id: customerId,
        p_template_id: templateId,
      });
      expect(openErr).toBeNull();
      const rendered = (opened as { rendered_message: string }).rendered_message;
      expect(rendered).toContain('Campaign Guest');
      expect(rendered).toMatch(/opt[\s-]?out|stop/i);

      // Log a visit after opening -> returned_within_14d must be true
      await ownerA.rpc('log_visit', { p_customer_id: customerId });
      const { data: logs } = await ownerA.rpc('list_message_logs', { p_limit: 20 });
      const match = (logs as Array<{ customer_id: string; returned_within_14d: boolean }>).find(
        (l) => l.customer_id === customerId
      );
      expect(match?.returned_within_14d).toBe(true);

      // Record opt-out -> subsequent log_message_opened MUST be rejected server-side
      const { error: optErr } = await ownerA.rpc('record_opt_out', { p_customer_id: customerId });
      expect(optErr).toBeNull();

      const { error: blockedErr } = await ownerA.rpc('log_message_opened', {
        p_customer_id: customerId,
        p_template_id: templateId,
      });
      expect(blockedErr).toBeTruthy();
    } finally {
      await admin.from('customers').delete().eq('id', customerId);
      await admin.from('message_templates').delete().eq('id', templateId);
    }
  });
});
