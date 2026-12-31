import { useState } from 'react';
import { Lock, LogOut } from 'lucide-react';
import toast from 'react-hot-toast';
import { Card, CardContent, Input, Button, Label } from '../ui';
import { useAuthStore } from '../../store/useAuthStore';

/**
 * Optional UI counter screen lock.
 * Verified server-side via scrypt `/api/admin/pin/verify` — NOT a replacement for Email/Password Auth.
 */
export function CounterLockModal() {
  const counterLocked = useAuthStore((s) => s.counterLocked);
  const shopContext = useAuthStore((s) => s.shopContext);
  const unlockCounter = useAuthStore((s) => s.unlockCounter);
  const signOut = useAuthStore((s) => s.signOut);

  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  if (!counterLocked || !shopContext?.has_counter_pin) return null;

  const handleUnlock = async (event) => {
    event.preventDefault();
    if (!/^\d{4,6}$/.test(pin.trim())) {
      setError('Enter your 4 to 6 digit counter PIN.');
      return;
    }

    setChecking(true);
    setError('');
    try {
      const ok = await unlockCounter(pin.trim());
      if (!ok) {
        setError('Incorrect counter PIN.');
        setPin('');
        return;
      }
      setPin('');
      toast.success('Counter unlocked');
    } catch (err) {
      setError(err.message || 'Could not verify PIN.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="counter-lock-title"
    >
      <Card className="w-full max-w-sm">
        <CardContent className="p-6">
          <div className="h-12 w-12 rounded-xl bg-brand-50 border border-brand-100 text-brand-700 flex items-center justify-center mx-auto mb-3">
            <Lock className="h-6 w-6" />
          </div>
          <h2
            id="counter-lock-title"
            className="text-lg font-semibold text-slate-900 text-center"
          >
            Counter Locked
          </h2>
          <p className="text-xs text-slate-500 text-center mt-1">
            {shopContext.shop_name} — Enter the counter PIN to continue.
          </p>

          <form onSubmit={handleUnlock} className="mt-5 space-y-3">
            <div>
              <Label htmlFor="unlock-pin">Counter PIN</Label>
              <Input
                id="unlock-pin"
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                autoFocus
                placeholder="••••"
                value={pin}
                onChange={(e) => {
                  setPin(e.target.value.replace(/\D/g, '').slice(0, 6));
                  setError('');
                }}
                error={error}
                className="text-center tracking-[0.35em] text-lg tabular-nums"
              />
            </div>

            <Button type="submit" fullWidth loading={checking}>
              Unlock Counter
            </Button>
          </form>

          <Button
            variant="ghost"
            fullWidth
            size="sm"
            onClick={() => signOut()}
            className="mt-3 text-slate-500"
          >
            <LogOut className="h-4 w-4" />
            Sign out instead
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
