import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ExternalLink, MessageCircle, Plus, Trash2, UserX } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { formatIstDate, formatIstTime } from '../lib/dates';
import { formatIndianPhone } from '../lib/phone';
import { SEGMENT_OPTIONS } from '../lib/segments';
import { supabase } from '../lib/supabase';
import { buildWaMeUrl, DEFAULT_OPT_OUT_LINE, renderMessageTemplate } from '../lib/whatsapp';
import type {
  CustomerSegment,
  LogMessageOpenedResult,
  MessageLogEntry,
  MessageTemplate,
  SegmentedCustomer,
} from '../types/domain';
import { Alert, Badge, Button, Card, EmptyState, Input, LoadingState } from '../components/ui';

/**
 * Owner-only Campaigns screen.
 * - Editable templates supporting {customer_name} and {cafe_name}
 * - Opens pre-filled wa.me links ONE consenting customer at a time (no automation)
 * - Logs opened messages and tracks visits within 14 days afterwards
 * - Strictly labels status "Opened" (never "Delivered")
 */
export function CampaignsPage() {
  const { cafe, user } = useAuth();

  const [templates, setTemplates] = useState<MessageTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [segment, setSegment] = useState<CustomerSegment>('lapsed');
  const [audience, setAudience] = useState<SegmentedCustomer[]>([]);
  const [logs, setLogs] = useState<MessageLogEntry[]>([]);

  const [loading, setLoading] = useState(true);
  const [loadingAudience, setLoadingAudience] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'warning'; text: string } | null>(null);

  // Template editor state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [tplName, setTplName] = useState('');
  const [tplBody, setTplBody] = useState('');
  const [savingTpl, setSavingTpl] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);

  const [openingId, setOpeningId] = useState<string | null>(null);
  const [optingOutId, setOptingOutId] = useState<string | null>(null);

  const loadTemplatesAndLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [tplRes, logRes] = await Promise.all([
        supabase
          .from('message_templates')
          .select('id, cafe_id, name, body, updated_by, created_at, updated_at')
          .order('created_at', { ascending: false }),
        supabase.rpc('list_message_logs', { p_limit: 50 }),
      ]);
      if (tplRes.error) throw tplRes.error;
      if (logRes.error) throw logRes.error;

      const tplList = (tplRes.data ?? []) as MessageTemplate[];
      setTemplates(tplList);
      setSelectedTemplateId((prev) =>
        prev && tplList.some((t) => t.id === prev) ? prev : (tplList[0]?.id ?? '')
      );
      setLogs((logRes.data ?? []) as MessageLogEntry[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load campaigns.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadAudience = useCallback(async (seg: CustomerSegment) => {
    setLoadingAudience(true);
    try {
      const { data, error: rpcErr } = await supabase.rpc('list_customers_segmented', {
        p_segment: seg,
        p_search: '',
      });
      if (rpcErr) throw rpcErr;
      // Show ONLY customers whose latest consent row is opted in
      const rows = ((data ?? []) as SegmentedCustomer[]).filter((c) => c.latest_marketing_opt_in);
      setAudience(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load consenting customers.');
    } finally {
      setLoadingAudience(false);
    }
  }, []);

  useEffect(() => {
    void loadTemplatesAndLogs();
  }, [loadTemplatesAndLogs]);

  useEffect(() => {
    void loadAudience(segment);
  }, [segment, loadAudience]);

  const startNewTemplate = () => {
    setEditingId(null);
    setTplName('');
    setTplBody('Hi {customer_name}, we miss you at {cafe_name}! Drop by this week for a fresh brew.');
    setEditorOpen(true);
  };

  const startEditTemplate = (tpl: MessageTemplate) => {
    setEditingId(tpl.id);
    setTplName(tpl.name);
    setTplBody(tpl.body);
    setEditorOpen(true);
  };

  const handleSaveTemplate = async (e: FormEvent) => {
    e.preventDefault();
    if (!cafe || !user) return;
    setError(null);
    setFeedback(null);

    if (tplName.trim().length < 2) {
      setError('Template name must be at least 2 characters.');
      return;
    }
    if (tplBody.trim().length < 5) {
      setError('Message text must be at least 5 characters.');
      return;
    }

    setSavingTpl(true);
    try {
      if (editingId) {
        const { error: updateErr } = await supabase
          .from('message_templates')
          .update({
            name: tplName.trim(),
            body: tplBody.trim(),
            updated_by: user.id,
          })
          .eq('id', editingId);
        if (updateErr) throw updateErr;
        setFeedback({ tone: 'success', text: 'Template updated.' });
      } else {
        const { data: inserted, error: insertErr } = await supabase
          .from('message_templates')
          .insert({
            cafe_id: cafe.id,
            name: tplName.trim(),
            body: tplBody.trim(),
            updated_by: user.id,
          })
          .select('id')
          .single();
        if (insertErr) throw insertErr;
        if (inserted) setSelectedTemplateId(inserted.id as string);
        setFeedback({ tone: 'success', text: 'Template created.' });
      }
      setEditorOpen(false);
      await loadTemplatesAndLogs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save template.');
    } finally {
      setSavingTpl(false);
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    setError(null);
    const { error: delErr } = await supabase.from('message_templates').delete().eq('id', id);
    if (delErr) {
      setError(delErr.message);
      return;
    }
    setFeedback({ tone: 'success', text: 'Template deleted.' });
    await loadTemplatesAndLogs();
  };

  const handleOpenWhatsApp = async (customer: SegmentedCustomer) => {
    if (!selectedTemplateId) {
      setError('Create or select a message template first.');
      return;
    }
    setOpeningId(customer.id);
    setError(null);
    setFeedback(null);
    try {
      const { data, error: rpcErr } = await supabase.rpc('log_message_opened', {
        p_customer_id: customer.id,
        p_template_id: selectedTemplateId,
      });
      if (rpcErr) throw rpcErr;

      const result = data as LogMessageOpenedResult;
      const waUrl = buildWaMeUrl(result.phone_digits, result.rendered_message);
      window.open(waUrl, '_blank', 'noopener,noreferrer');

      setFeedback({
        tone: 'success',
        text: `Marked as opened for ${customer.name}. Tap Send inside WhatsApp to finish.`,
      });
      await loadTemplatesAndLogs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open WhatsApp message.');
      await loadAudience(segment);
    } finally {
      setOpeningId(null);
    }
  };

  const handleOptOut = async (customer: SegmentedCustomer) => {
    setOptingOutId(customer.id);
    setError(null);
    setFeedback(null);
    try {
      const { error: rpcErr } = await supabase.rpc('record_opt_out', {
        p_customer_id: customer.id,
      });
      if (rpcErr) throw rpcErr;
      setFeedback({
        tone: 'warning',
        text: `${customer.name} opted out. They will no longer appear in campaign lists.`,
      });
      await loadAudience(segment);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record opt-out.');
    } finally {
      setOptingOutId(null);
    }
  };

  const activeTemplate = templates.find((t) => t.id === selectedTemplateId) ?? null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-espresso-900">Campaigns</h1>
        <p className="text-sm text-espresso-700">
          Open pre-filled WhatsApp messages one consenting customer at a time. No automated sending.
        </p>
      </div>

      {feedback && <Alert tone={feedback.tone}>{feedback.text}</Alert>}
      {error && <Alert tone="error">{error}</Alert>}

      {/* Templates */}
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-espresso-900">Message templates</h2>
            <p className="text-xs text-espresso-700">
              Use <code>{'{customer_name}'}</code> and <code>{'{cafe_name}'}</code>. “{DEFAULT_OPT_OUT_LINE}” is added automatically if missing.
            </p>
          </div>
          <Button variant="secondary" onClick={startNewTemplate}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            New template
          </Button>
        </div>

        {editorOpen && (
          <form
            onSubmit={(e) => void handleSaveTemplate(e)}
            className="space-y-3 rounded-xl border border-cream-300 bg-white p-4"
          >
            <Input
              label="Template name"
              placeholder="e.g. Win back lapsed regular"
              value={tplName}
              onChange={(e) => setTplName(e.target.value)}
              maxLength={80}
              required
            />
            <div className="space-y-1.5">
              <label htmlFor="tpl-body" className="block text-sm font-medium text-espresso-900">
                Message text
              </label>
              <textarea
                id="tpl-body"
                rows={4}
                maxLength={1000}
                value={tplBody}
                onChange={(e) => setTplBody(e.target.value)}
                required
                className="w-full rounded-xl border border-cream-300 bg-cream-50 p-3 text-sm text-espresso-900 focus:outline-none focus:ring-2 focus:ring-amber-roast"
              />
            </div>
            <div className="rounded-lg bg-cream-100 p-3 text-xs text-espresso-800">
              <p className="mb-1 font-semibold uppercase tracking-wide text-espresso-700">Preview</p>
              <p className="whitespace-pre-wrap">
                {renderMessageTemplate(tplBody || ' ', 'Ananya', cafe?.name ?? 'Your Cafe')}
              </p>
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="secondary" onClick={() => setEditorOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={savingTpl}>
                {editingId ? 'Save changes' : 'Create template'}
              </Button>
            </div>
          </form>
        )}

        {loading ? (
          <LoadingState label="Loading templates…" />
        ) : templates.length === 0 ? (
          <EmptyState
            icon={<MessageCircle className="h-8 w-8" aria-hidden="true" />}
            title="No templates yet"
            description="Create a short template to start reaching out to consenting customers."
          />
        ) : (
          <div className="space-y-2">
            {templates.map((tpl) => {
              const selected = tpl.id === selectedTemplateId;
              return (
                <div
                  key={tpl.id}
                  className={`flex items-start justify-between gap-3 rounded-xl border p-3 ${
                    selected ? 'border-amber-roast bg-amber-soft/50' : 'border-cream-300 bg-white'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedTemplateId(tpl.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="text-sm font-bold text-espresso-900">
                      {tpl.name}{' '}
                      {selected && <Badge tone="warning">Selected</Badge>}
                    </p>
                    <p className="mt-1 line-clamp-2 text-xs text-espresso-700">{tpl.body}</p>
                  </button>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button variant="ghost" className="min-h-[36px] px-2 text-xs" onClick={() => startEditTemplate(tpl)}>
                      Edit
                    </Button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteTemplate(tpl.id)}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-terracotta-600 hover:bg-terracotta-100"
                      aria-label={`Delete ${tpl.name}`}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Consenting customer queue */}
      <Card className="space-y-4">
        <div>
          <h2 className="text-lg font-bold text-espresso-900">Consenting customers</h2>
          <p className="text-xs text-espresso-700">
            Only customers currently opted in to marketing appear here. Messages open inside WhatsApp for manual sending.
          </p>
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1">
          {SEGMENT_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setSegment(opt.id)}
              className={`min-h-[38px] shrink-0 rounded-full px-3.5 text-xs font-semibold ${
                segment === opt.id
                  ? 'bg-espresso-900 text-cream-50'
                  : 'border border-cream-300 bg-white text-espresso-800 hover:bg-cream-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {loadingAudience ? (
          <LoadingState label="Finding consenting customers…" />
        ) : audience.length === 0 ? (
          <p className="rounded-xl bg-cream-100 p-4 text-sm text-espresso-700">
            No opted-in customers match this segment.
          </p>
        ) : (
          <div className="space-y-2.5">
            {audience.map((c) => (
              <div
                key={c.id}
                className="flex flex-col gap-3 rounded-xl border border-cream-300 bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-espresso-900">{c.name}</p>
                  <p className="text-xs text-espresso-700">
                    {formatIndianPhone(c.phone)} • {c.visits_30d} visits in 30d
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    variant="secondary"
                    loading={optingOutId === c.id}
                    onClick={() => void handleOptOut(c)}
                    className="min-h-[40px] px-3 text-xs"
                  >
                    <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                    Opt out
                  </Button>
                  <Button
                    variant="success"
                    disabled={!activeTemplate}
                    loading={openingId === c.id}
                    onClick={() => void handleOpenWhatsApp(c)}
                    className="min-h-[40px] px-3 text-xs"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    Open WhatsApp
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Opened messages log */}
      <Card className="space-y-3">
        <div>
          <h2 className="text-lg font-bold text-espresso-900">Opened messages</h2>
          <p className="text-xs text-espresso-700">
            Tracked as <strong>opened</strong> (not delivered) when you launch WhatsApp from here, with 14-day return visits.
          </p>
        </div>

        {logs.length === 0 ? (
          <p className="text-sm text-espresso-700">No messages opened yet.</p>
        ) : (
          <div className="space-y-2">
            {logs.map((log) => (
              <div
                key={log.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cream-300 bg-white px-3.5 py-2.5 text-sm"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-espresso-900">
                    {log.customer_name} • <span className="font-normal text-espresso-700">{log.template_name}</span>
                  </p>
                  <p className="text-xs text-espresso-700">
                    Opened {formatIstDate(log.opened_at)} at {formatIstTime(log.opened_at)} IST
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Badge tone="neutral">Opened</Badge>
                  {log.returned_within_14d && (
                    <Badge tone="success">
                      Returned{log.return_visit_at ? ` ${formatIstDate(log.return_visit_at)}` : ''}
                    </Badge>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
