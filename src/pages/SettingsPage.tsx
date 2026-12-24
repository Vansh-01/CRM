import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Gift, Trash2, UserPlus } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { formatIstDate } from '../lib/dates';
import { isValidHttpsUrl, isValidSlug } from '../lib/slug';
import { supabase } from '../lib/supabase';
import type { RewardRule, StaffInvite, TeamMember } from '../types/domain';
import { Alert, Badge, Button, Card, Input, LoadingState } from '../components/ui';

export function SettingsPage() {
  const { cafe, refreshContext } = useAuth();

  // Cafe profile form
  const [name, setName] = useState(cafe?.name ?? '');
  const [slug, setSlug] = useState(cafe?.slug ?? '');
  const [address, setAddress] = useState(cafe?.address ?? '');
  const [logoUrl, setLogoUrl] = useState(cafe?.logo_url ?? '');
  const [savingCafe, setSavingCafe] = useState(false);
  const [cafeFeedback, setCafeFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  // Team & invites
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [invites, setInvites] = useState<StaffInvite[]>([]);
  const [loadingTeam, setLoadingTeam] = useState(true);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviting, setInviting] = useState(false);
  const [teamFeedback, setTeamFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  // Reward rule (Phase 2)
  const [activeRule, setActiveRule] = useState<RewardRule | null>(null);
  const [visitsRequired, setVisitsRequired] = useState('6');
  const [rewardText, setRewardText] = useState('');
  const [savingRule, setSavingRule] = useState(false);
  const [ruleFeedback, setRuleFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!cafe) return;
    setName(cafe.name);
    setSlug(cafe.slug);
    setAddress(cafe.address);
    setLogoUrl(cafe.logo_url ?? '');
  }, [cafe]);

  const loadTeam = useCallback(async () => {
    if (!cafe) return;
    setLoadingTeam(true);
    try {
      const [{ data: teamData, error: teamErr }, { data: inviteData, error: inviteErr }] = await Promise.all([
        supabase.rpc('list_cafe_team'),
        supabase
          .from('staff_invites')
          .select('id, cafe_id, email, role, expires_at, accepted_at, created_at')
          .eq('cafe_id', cafe.id)
          .is('accepted_at', null)
          .order('created_at', { ascending: false }),
      ]);
      if (teamErr) throw teamErr;
      if (inviteErr) throw inviteErr;
      setTeam((teamData ?? []) as TeamMember[]);
      setInvites((inviteData ?? []) as StaffInvite[]);
    } catch (err) {
      setTeamFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not load team list.',
      });
    } finally {
      setLoadingTeam(false);
    }
  }, [cafe]);

  const loadRewardRule = useCallback(async () => {
    if (!cafe) return;
    const { data, error: ruleErr } = await supabase
      .from('reward_rules')
      .select('id, cafe_id, visits_required, reward_text, active, created_at, updated_at')
      .eq('active', true)
      .maybeSingle();

    if (ruleErr) {
      setRuleFeedback({ tone: 'error', text: ruleErr.message });
      return;
    }

    const rule = (data as RewardRule | null) ?? null;
    setActiveRule(rule);
    if (rule) {
      setVisitsRequired(String(rule.visits_required));
      setRewardText(rule.reward_text);
    }
  }, [cafe]);

  useEffect(() => {
    void loadTeam();
    void loadRewardRule();
  }, [loadTeam, loadRewardRule]);

  if (!cafe) return null;

  const handleSaveCafe = async (e: FormEvent) => {
    e.preventDefault();
    setCafeFeedback(null);

    const cleanedSlug = slug.trim().toLowerCase();
    if (!isValidSlug(cleanedSlug)) {
      setCafeFeedback({ tone: 'error', text: 'Slug must use lowercase letters, numbers, and hyphens only.' });
      return;
    }
    if (!isValidHttpsUrl(logoUrl)) {
      setCafeFeedback({ tone: 'error', text: 'Logo URL must start with https://' });
      return;
    }

    setSavingCafe(true);
    try {
      const { error: updateErr } = await supabase
        .from('cafes')
        .update({
          name: name.trim(),
          slug: cleanedSlug,
          address: address.trim(),
          logo_url: logoUrl.trim() || null,
        })
        .eq('id', cafe.id);

      if (updateErr) throw updateErr;
      await refreshContext();
      setCafeFeedback({ tone: 'success', text: 'Cafe details saved.' });
    } catch (err) {
      setCafeFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not save cafe details.',
      });
    } finally {
      setSavingCafe(false);
    }
  };

  const handleInviteStaff = async (e: FormEvent) => {
    e.preventDefault();
    setTeamFeedback(null);
    setInviting(true);
    try {
      const { data, error: fnErr } = await supabase.functions.invoke('invite-staff', {
        body: { email: inviteEmail.trim().toLowerCase() },
      });
      if (fnErr) throw fnErr;

      const body = data as { error?: string; note?: string };
      if (body.error) throw new Error(body.error);

      setInviteEmail('');
      setTeamFeedback({ tone: 'success', text: body.note ?? 'Staff invite sent.' });
      await loadTeam();
    } catch (err) {
      setTeamFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not send invite.',
      });
    } finally {
      setInviting(false);
    }
  };

  const handleCancelInvite = async (id: string) => {
    setTeamFeedback(null);
    const { error: delErr } = await supabase.from('staff_invites').delete().eq('id', id);
    if (delErr) {
      setTeamFeedback({ tone: 'error', text: delErr.message });
      return;
    }
    await loadTeam();
  };

  const handleSaveRule = async (e: FormEvent) => {
    e.preventDefault();
    setRuleFeedback(null);

    const parsedVisits = Number(visitsRequired);
    if (!Number.isInteger(parsedVisits) || parsedVisits < 1 || parsedVisits > 100) {
      setRuleFeedback({ tone: 'error', text: 'Visits required must be a whole number from 1 to 100.' });
      return;
    }
    if (rewardText.trim().length < 2) {
      setRuleFeedback({ tone: 'error', text: 'Enter a reward description (at least 2 characters).' });
      return;
    }

    setSavingRule(true);
    try {
      const { data, error: rpcErr } = await supabase.rpc('set_reward_rule', {
        p_visits_required: parsedVisits,
        p_reward_text: rewardText.trim(),
      });
      if (rpcErr) throw rpcErr;
      setActiveRule(data as RewardRule);
      setRuleFeedback({
        tone: 'success',
        text: 'Reward rule updated. Already-redeemed visits stay used and will not earn again.',
      });
    } catch (err) {
      setRuleFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not save reward rule.',
      });
    } finally {
      setSavingRule(false);
    }
  };

  const handleRemoveStaff = async (membershipId: string) => {
    setTeamFeedback(null);
    const { error: rpcErr } = await supabase.rpc('remove_staff_member', {
      p_membership_id: membershipId,
    });
    if (rpcErr) {
      setTeamFeedback({ tone: 'error', text: rpcErr.message });
      return;
    }
    setTeamFeedback({ tone: 'success', text: 'Staff member removed.' });
    await loadTeam();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-espresso-900">Settings</h1>
        <p className="text-sm text-espresso-700">Manage your reward rule, cafe profile, and staff access.</p>
      </div>

      {/* Reward rule (Phase 2) */}
      <Card className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-espresso-900">
              <Gift className="h-5 w-5 text-amber-roast" aria-hidden="true" />
              Reward rule
            </h2>
            <p className="text-sm text-espresso-700">
              Changing this rule never lets already-redeemed visits earn again.
            </p>
          </div>
          {activeRule && (
            <Badge tone="success">Active</Badge>
          )}
        </div>

        <form onSubmit={(e) => void handleSaveRule(e)} className="space-y-4">
          {ruleFeedback && <Alert tone={ruleFeedback.tone}>{ruleFeedback.text}</Alert>}
          <div className="grid gap-4 sm:grid-cols-3">
            <Input
              label="Visits required"
              type="number"
              inputMode="numeric"
              min={1}
              max={100}
              value={visitsRequired}
              onChange={(e) => setVisitsRequired(e.target.value)}
              required
            />
            <div className="sm:col-span-2">
              <Input
                label="Reward"
                placeholder="e.g. Free coffee"
                value={rewardText}
                onChange={(e) => setRewardText(e.target.value)}
                maxLength={160}
                required
              />
            </div>
          </div>
          {activeRule && (
            <p className="rounded-xl bg-cream-200/70 px-3.5 py-2.5 text-xs text-espresso-800">
              Current rule: <strong>{activeRule.reward_text}</strong> after{' '}
              <strong>{activeRule.visits_required}</strong> unused visits.
            </p>
          )}
          <Button type="submit" loading={savingRule}>
            {activeRule ? 'Update reward rule' : 'Save reward rule'}
          </Button>
        </form>
      </Card>

      {/* Cafe Profile */}
      <Card>
        <h2 className="mb-4 text-lg font-bold text-espresso-900">Cafe profile</h2>
        <form onSubmit={(e) => void handleSaveCafe(e)} className="space-y-4">
          {cafeFeedback && <Alert tone={cafeFeedback.tone}>{cafeFeedback.text}</Alert>}
          <Input
            label="Cafe name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <Input
            label="Signup link slug"
            value={slug}
            onChange={(e) => setSlug(e.target.value.toLowerCase())}
            hint={`QR signup URL: /join/${slug || cafe.slug}`}
            required
          />
          <Input
            label="Address"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
          />
          <Input
            label="Logo URL (optional)"
            type="url"
            placeholder="https://example.com/logo.png"
            value={logoUrl}
            onChange={(e) => setLogoUrl(e.target.value)}
            hint="Use an https:// image link"
          />
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-cream-200/70 px-3.5 py-2.5 text-xs text-espresso-800">
            <span>
              Status: <strong className="uppercase">{cafe.status}</strong> • Plan:{' '}
              <strong className="uppercase">{cafe.plan}</strong>
            </span>
            {cafe.trial_ends_at && cafe.status === 'trial' && (
              <span>Trial ends {formatIstDate(cafe.trial_ends_at)}</span>
            )}
            {cafe.renews_at && cafe.status === 'active' && (
              <span>Renews {formatIstDate(cafe.renews_at)}</span>
            )}
          </div>
          <Button type="submit" loading={savingCafe}>
            Save cafe details
          </Button>
        </form>
      </Card>

      {/* Staff Invites & Team */}
      <Card className="space-y-4">
        <div>
          <h2 className="text-lg font-bold text-espresso-900">Staff access</h2>
          <p className="text-sm text-espresso-700">
            Staff can search/add customers and log visits. They cannot change settings or see analytics.
          </p>
        </div>

        {teamFeedback && <Alert tone={teamFeedback.tone}>{teamFeedback.text}</Alert>}

        <form onSubmit={(e) => void handleInviteStaff(e)} className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="flex-1">
            <Input
              label="Invite staff by email"
              type="email"
              placeholder="barista@yourcafe.in"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              required
            />
          </div>
          <Button type="submit" size="lg" loading={inviting}>
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            Send invite
          </Button>
        </form>

        {loadingTeam ? (
          <LoadingState label="Loading team…" />
        ) : (
          <div className="space-y-4 pt-2">
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-espresso-700">
                Active team
              </h3>
              {team.map((member) => (
                <div
                  key={member.membership_id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-cream-300 bg-white px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-espresso-900">{member.email}</p>
                    <p className="text-xs text-espresso-700">
                      Joined {formatIstDate(member.created_at)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={member.role === 'owner' ? 'accent' : 'neutral'}>{member.role}</Badge>
                    {member.role === 'staff' && (
                      <button
                        type="button"
                        onClick={() => void handleRemoveStaff(member.membership_id)}
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-terracotta-600 hover:bg-terracotta-100"
                        aria-label={`Remove ${member.email}`}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {invites.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-espresso-700">
                  Pending invites
                </h3>
                {invites.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-cream-300 bg-cream-100 px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-espresso-900">{inv.email}</p>
                      <p className="text-xs text-espresso-700">
                        Expires {formatIstDate(inv.expires_at)}
                      </p>
                    </div>
                    <Button variant="ghost" onClick={() => void handleCancelInvite(inv.id)}>
                      Cancel
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
