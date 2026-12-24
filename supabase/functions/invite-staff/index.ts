import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.46.2';
import { getCorsHeaders, jsonResponse } from '../_shared/cors.ts';
import { createAdminClient } from '../_shared/supabaseAdmin.ts';

interface InvitePayload {
  email?: unknown;
}

/**
 * Owner-only Edge Function to invite a staff member to the owner's cafe.
 * Never trusts cafe_id or role from the request body:
 * - cafe_id is resolved strictly from the caller's verified owner membership.
 * - role is always fixed to 'staff' here.
 */
Deno.serve(async (req: Request) => {
  const cors = getCorsHeaders(req);
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: cors });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405, cors);
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    return jsonResponse({ error: 'Authentication required' }, 401, cors);
  }

  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!url || !anonKey) {
    return jsonResponse({ error: 'Server misconfigured' }, 500, cors);
  }

  // Verify caller JWT using anon client bound to caller's Authorization header
  const callerClient = createClient(url, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: userRes, error: userErr } = await callerClient.auth.getUser();
  if (userErr || !userRes.user) {
    return jsonResponse({ error: 'Invalid session' }, 401, cors);
  }

  let body: InvitePayload;
  try {
    body = (await req.json()) as InvitePayload;
  } catch {
    return jsonResponse({ error: 'Invalid request body' }, 400, cors);
  }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return jsonResponse({ error: 'Please enter a valid email address.' }, 400, cors);
  }

  try {
    const admin = createAdminClient();

    // Verify caller is an owner of an active/trial cafe (never trust browser cafe_id)
    const { data: membership, error: memErr } = await admin
      .from('memberships')
      .select('cafe_id, role, cafes!inner(status, name)')
      .eq('user_id', userRes.user.id)
      .eq('role', 'owner')
      .maybeSingle();

    if (memErr || !membership) {
      return jsonResponse({ error: 'Only cafe owners can invite staff.' }, 403, cors);
    }

    const cafeRecord = membership.cafes as unknown as { status: string; name: string };
    if (cafeRecord.status !== 'trial' && cafeRecord.status !== 'active') {
      return jsonResponse({ error: 'Suspended cafes cannot invite staff.' }, 403, cors);
    }

    // Check if an unaccepted invite already exists
    const { data: existingInvite } = await admin
      .from('staff_invites')
      .select('id')
      .eq('cafe_id', membership.cafe_id)
      .ilike('email', email)
      .is('accepted_at', null)
      .maybeSingle();

    if (existingInvite) {
      return jsonResponse({ error: 'A pending invite already exists for this email.' }, 409, cors);
    }

    const { data: inviteRow, error: inviteErr } = await admin
      .from('staff_invites')
      .insert({
        cafe_id: membership.cafe_id,
        email,
        role: 'staff',
        invited_by: userRes.user.id,
      })
      .select('id, email, role, expires_at, created_at')
      .single();

    if (inviteErr || !inviteRow) {
      return jsonResponse({ error: 'Could not save staff invite.' }, 500, cors);
    }

    // Send invite email via Supabase Auth Admin API
    const redirectOrigin = Deno.env.get('PUBLIC_APP_URL') ?? 'http://localhost:5173';
    const { error: emailErr } = await admin.auth.admin.inviteUserByEmail(email, {
      redirectTo: `${redirectOrigin.replace(/\/$/, '')}/set-password`,
    });

    if (emailErr) {
      // Keep the invite row if the user already has an Auth account so they can sign in and accept it.
      const alreadyRegistered = emailErr.message.toLowerCase().includes('already');
      if (!alreadyRegistered) {
        await admin.from('staff_invites').delete().eq('id', inviteRow.id);
        return jsonResponse({ error: `Could not send invite email: ${emailErr.message}` }, 502, cors);
      }

      return jsonResponse(
        {
          invite: inviteRow,
          note: 'Invite saved. This email already has an account — ask them to sign in to join your cafe.',
        },
        201,
        cors
      );
    }

    return jsonResponse(
      {
        invite: inviteRow,
        note: 'Invite email sent.',
      },
      201,
      cors
    );
  } catch {
    return jsonResponse({ error: 'Server error' }, 500, cors);
  }
});
