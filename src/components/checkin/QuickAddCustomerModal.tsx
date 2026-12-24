import { useState, type FormEvent } from 'react';
import { MONTHS, isValidBirthday } from '../../lib/dates';
import { normalizeIndianPhone } from '../../lib/phone';
import { supabase } from '../../lib/supabase';
import type { AddCustomerResult, Customer } from '../../types/domain';
import { Alert, Button, Input, Modal } from '../ui';

interface QuickAddCustomerModalProps {
  open: boolean;
  initialPhone?: string;
  onClose: () => void;
  onResolved: (customer: Customer, wasExisting: boolean) => void;
}

export function QuickAddCustomerModal({
  open,
  initialPhone = '',
  onClose,
  onResolved,
}: QuickAddCustomerModalProps) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState(initialPhone);
  const [birthDay, setBirthDay] = useState('');
  const [birthMonth, setBirthMonth] = useState('');
  const [marketingOptIn, setMarketingOptIn] = useState(false); // Separate unticked consent box
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resetAndClose = () => {
    setName('');
    setPhone('');
    setBirthDay('');
    setBirthMonth('');
    setMarketingOptIn(false);
    setError(null);
    onClose();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Please enter the customer name.');
      return;
    }

    const normalized = normalizeIndianPhone(phone || initialPhone);
    if (!normalized) {
      setError('Enter a valid 10-digit Indian mobile number.');
      return;
    }

    const dayVal = birthDay ? Number(birthDay) : null;
    const monthVal = birthMonth ? Number(birthMonth) : null;
    if (!isValidBirthday(dayVal, monthVal)) {
      setError('Select both day and month for a valid birthday, or leave both empty.');
      return;
    }

    setSaving(true);
    try {
      const { data, error: rpcErr } = await supabase.rpc('add_customer', {
        p_name: trimmedName,
        p_phone: normalized,
        p_birth_day: dayVal,
        p_birth_month: monthVal,
        p_marketing_opt_in: marketingOptIn,
      });

      if (rpcErr) {
        throw rpcErr;
      }

      const result = data as AddCustomerResult;
      onResolved(result.customer, result.status === 'exists');
      resetAndClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add customer.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} title="Add new customer" onClose={resetAndClose}>
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}

        <Input
          label="Customer name"
          placeholder="e.g. Priya Sharma"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          autoFocus
          maxLength={120}
        />

        <Input
          label="Mobile number"
          type="tel"
          inputMode="numeric"
          placeholder="98100 12345"
          value={phone || initialPhone}
          onChange={(e) => setPhone(e.target.value)}
          hint="Indian 10-digit mobile number"
          required
        />

        <div className="space-y-1.5">
          <p className="text-sm font-medium text-espresso-900">Birthday (optional)</p>
          <div className="grid grid-cols-2 gap-3">
            <select
              aria-label="Birth day"
              value={birthDay}
              onChange={(e) => setBirthDay(e.target.value)}
              className="min-h-[48px] rounded-xl border border-cream-300 bg-white px-3 text-base text-espresso-900 focus:outline-none focus:ring-2 focus:ring-amber-roast"
            >
              <option value="">Day</option>
              {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <select
              aria-label="Birth month"
              value={birthMonth}
              onChange={(e) => setBirthMonth(e.target.value)}
              className="min-h-[48px] rounded-xl border border-cream-300 bg-white px-3 text-base text-espresso-900 focus:outline-none focus:ring-2 focus:ring-amber-roast"
            >
              <option value="">Month</option>
              {MONTHS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-cream-300 bg-white p-3">
          <input
            type="checkbox"
            checked={marketingOptIn}
            onChange={(e) => setMarketingOptIn(e.target.checked)}
            className="mt-1 h-5 w-5 rounded border-cream-300 text-amber-roast focus:ring-amber-roast"
          />
          <span className="text-xs leading-relaxed text-espresso-800">
            Customer asked to receive WhatsApp offers and updates from this cafe. Leave unticked unless they agreed.
          </span>
        </label>

        <div className="flex gap-2 pt-1">
          <Button type="button" variant="secondary" fullWidth onClick={resetAndClose}>
            Cancel
          </Button>
          <Button type="submit" fullWidth loading={saving}>
            Save customer
          </Button>
        </div>
      </form>
    </Modal>
  );
}
