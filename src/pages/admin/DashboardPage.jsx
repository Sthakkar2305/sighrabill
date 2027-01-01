import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  IndianRupee,
  TrendingUp,
  ShoppingBag,
  Clock,
  CheckCircle2,
  Banknote,
  Smartphone,
  Receipt,
  BarChart3,
  RefreshCw,
  AlertCircle,
  ArrowRight,
  Plus,
  QrCode,
  ClipboardList,
} from 'lucide-react';
import {
  PageHeader,
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  EmptyState,
  Button,
  Input,
  Skeleton,
} from '../../components/ui';
import { fetchShopAnalytics } from '../../lib/analytics';
import { resolveDateFilter } from '../../utils/dateRange';
import { useAuthStore } from '../../store/useAuthStore';
import { DATE_FILTERS, ROUTES } from '../../config/constants';
import { formatCurrency } from '../../utils/format';
import { cn } from '../../utils/cn';

export default function DashboardPage() {
  const shopContext = useAuthStore((s) => s.shopContext);
  const isAdmin = useAuthStore((s) => s.isAdminRole());
  const shopId = shopContext?.shop_id;
  const currency = shopContext?.currency || 'INR';
  const timezone = shopContext?.timezone || 'Asia/Kolkata';

  const [dateFilter, setDateFilter] = useState('today');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadAnalytics = useCallback(
    async ({ silent = false } = {}) => {
      if (!shopId) return;
      if (dateFilter === 'custom' && (!customStart || !customEnd)) {
        setLoading(false);
        return;
      }
      if (!silent) {
        setLoading(true);
        setError('');
      }
      try {
        const { startDate, endDate } = resolveDateFilter(dateFilter, {
          timezone,
          customStart,
          customEnd,
        });
        const res = await fetchShopAnalytics({ shopId, startDate, endDate });
        setData(res);
      } catch (err) {
        if (!silent) setError(err.message || 'Could not load dashboard metrics.');
      } finally {
        setLoading(false);
      }
    },
    [shopId, dateFilter, customStart, customEnd, timezone]
  );

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  // Visibility-aware 15s live refresh (pauses when tab hidden to save Neon compute)
  useEffect(() => {
    if (!shopId) return undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadAnalytics({ silent: true });
      }
    }, 15000);
    return () => window.clearInterval(timer);
  }, [shopId, loadAnalytics]);

  const summary = data?.summary;
  const topProducts = data?.top_products || [];
  const showCostProfit = Boolean(data?.includes_cost_profit && isAdmin);

  const metricCards = summary
    ? [
        {
          label: 'Revenue',
          value: formatCurrency(summary.gross_revenue, currency),
          icon: IndianRupee,
          tone: 'text-slate-900',
        },
        ...(showCostProfit
          ? [
              {
                label: 'Total Cost',
                value: formatCurrency(summary.total_cost, currency),
                icon: Receipt,
                tone: 'text-slate-700',
              },
              {
                label: 'Net Profit',
                value: formatCurrency(summary.net_profit, currency),
                icon: TrendingUp,
                tone:
                  Number(summary.net_profit) < 0
                    ? 'text-rose-700'
                    : 'text-emerald-700',
              },
            ]
          : []),
        {
          label: 'Total Orders',
          value: String(summary.total_orders ?? 0),
          icon: ShoppingBag,
          tone: 'text-slate-900',
        },
        {
          label: 'Unpaid Bills',
          value: String(summary.pending_orders ?? 0),
          icon: Clock,
          tone:
            Number(summary.pending_orders) > 0
              ? 'text-amber-700'
              : 'text-slate-900',
        },
        {
          label: 'Paid Bills',
          value: String(summary.completed_orders ?? 0),
          icon: CheckCircle2,
          tone:
            Number(summary.completed_orders) > 0
              ? 'text-emerald-700'
              : 'text-slate-900',
        },
        {
          label: 'Cash Collection',
          value: formatCurrency(summary.cash_sales, currency),
          icon: Banknote,
          tone: 'text-slate-900',
        },
        {
          label: 'UPI / QR Collection',
          value: formatCurrency(summary.upi_sales, currency),
          icon: Smartphone,
          tone: 'text-slate-900',
        },
      ]
    : [];

  return (
    <div>
      <PageHeader
        title={shopContext?.shop_name || 'Home'}
        description="Your daily shop summary and quick actions."
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={() => loadAnalytics()}
            disabled={loading}
          >
            <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
            Refresh
          </Button>
        }
      />

      {/* Quick Actions — easy 4-step workflow for shop owners */}
      <section aria-label="Quick actions" className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 mb-5">
        <Link
          to={ROUTES.ADMIN.PRODUCTS}
          className="rounded-xl bg-white border border-slate-200 hover:border-brand-300 hover:bg-brand-50/40 p-3.5 flex items-center gap-3 transition-colors"
        >
          <div className="h-9 w-9 rounded-lg bg-brand-50 text-brand-700 flex items-center justify-center shrink-0">
            <Plus className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 truncate">1. Add Products</div>
            <div className="text-[11px] text-slate-500 truncate">Name &amp; price only</div>
          </div>
        </Link>
        <Link
          to={ROUTES.ADMIN.QR}
          className="rounded-xl bg-white border border-slate-200 hover:border-brand-300 hover:bg-brand-50/40 p-3.5 flex items-center gap-3 transition-colors"
        >
          <div className="h-9 w-9 rounded-lg bg-brand-50 text-brand-700 flex items-center justify-center shrink-0">
            <QrCode className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 truncate">2. Menu QR</div>
            <div className="text-[11px] text-slate-500 truncate">Print for customers</div>
          </div>
        </Link>
        <Link
          to={ROUTES.ADMIN.BILLING}
          className="rounded-xl bg-white border border-slate-200 hover:border-brand-300 hover:bg-brand-50/40 p-3.5 flex items-center gap-3 transition-colors"
        >
          <div className="h-9 w-9 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <Receipt className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 truncate">3. Quick Bill</div>
            <div className="text-[11px] text-slate-500 truncate">Make walk-in bill</div>
          </div>
        </Link>
        <Link
          to={ROUTES.ADMIN.ORDERS}
          className="rounded-xl bg-white border border-slate-200 hover:border-brand-300 hover:bg-brand-50/40 p-3.5 flex items-center gap-3 transition-colors"
        >
          <div className="h-9 w-9 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
            <ClipboardList className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 truncate">4. Bills &amp; Returns</div>
            <div className="text-[11px] text-slate-500 truncate">Search bill or return</div>
          </div>
        </Link>
      </section>

      <div className="space-y-3 mb-5">
        <div
          className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-4 px-4 sm:mx-0 sm:px-0"
          role="tablist"
          aria-label="Date range filter"
        >
          {DATE_FILTERS.map((filter) => (
            <button
              key={filter.id}
              type="button"
              role="tab"
              aria-selected={dateFilter === filter.id}
              onClick={() => setDateFilter(filter.id)}
              className={cn(
                'h-9 px-3.5 rounded-lg text-sm font-medium whitespace-nowrap transition-colors border shrink-0',
                dateFilter === filter.id
                  ? 'bg-brand-700 text-white border-brand-700'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
              )}
            >
              {filter.label}
            </button>
          ))}
        </div>

        {dateFilter === 'custom' && (
          <div className="flex flex-col sm:flex-row gap-2.5 max-w-md">
            <Input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              aria-label="Start date"
            />
            <Input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              aria-label="End date"
            />
          </div>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
            <Skeleton key={n} className="h-24 w-full rounded-xl" />
          ))}
        </div>
      ) : error ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={AlertCircle}
              title="Could not load dashboard metrics"
              description={error}
              action={
                <Button variant="secondary" size="sm" onClick={() => loadAnalytics()}>
                  Try Again
                </Button>
              }
            />
          </CardContent>
        </Card>
      ) : dateFilter === 'custom' && (!customStart || !customEnd) ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={Clock}
              title="Select a start and end date"
              description="Choose both dates above to calculate metrics for a custom range."
            />
          </CardContent>
        </Card>
      ) : (
        <>
          <section
            aria-label="Key metrics"
            className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5"
          >
            {metricCards.map(({ label, value, icon: Icon, tone }) => (
              <Card key={label}>
                <CardContent className="p-4">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-xs sm:text-sm font-medium text-slate-500 truncate">
                      {label}
                    </span>
                    <div className="h-8 w-8 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                      <Icon className="h-4 w-4" strokeWidth={1.85} />
                    </div>
                  </div>
                  <div
                    className={cn(
                      'text-lg sm:text-2xl font-semibold tabular-nums truncate',
                      tone
                    )}
                  >
                    {value}
                  </div>
                </CardContent>
              </Card>
            ))}
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <Card className="lg:col-span-2">
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle>Top-Selling Products</CardTitle>
                <Link
                  to={ROUTES.ADMIN.ANALYTICS}
                  className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline"
                >
                  Full Analytics
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </CardHeader>
              <CardContent>
                {topProducts.length === 0 ? (
                  <EmptyState
                    icon={BarChart3}
                    title="No orders in this range"
                    description="Top-selling items appear automatically once non-cancelled orders are recorded."
                    className="py-8"
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm border-collapse">
                      <thead>
                        <tr className="border-b border-slate-100 text-xs text-slate-500 text-left">
                          <th className="py-2 pr-3 font-medium">Product</th>
                          <th className="py-2 px-3 font-medium text-right">Qty</th>
                          <th className="py-2 px-3 font-medium text-right">Revenue</th>
                          {showCostProfit && (
                            <th className="py-2 pl-3 font-medium text-right">Profit</th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {topProducts.slice(0, 6).map((row) => (
                          <tr key={row.item_name}>
                            <td className="py-2.5 pr-3 font-medium text-slate-900">
                              {row.item_name}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums text-slate-700">
                              {row.quantity_sold}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums font-medium text-slate-900">
                              {formatCurrency(row.revenue, currency)}
                            </td>
                            {showCostProfit && (
                              <td className="py-2.5 pl-3 text-right tabular-nums font-medium text-emerald-700">
                                {formatCurrency(row.profit, currency)}
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Average Order Value</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col items-start justify-center min-h-[160px] space-y-2">
                <div className="text-3xl font-semibold text-slate-900 tabular-nums">
                  {formatCurrency(summary?.average_order_value ?? 0, currency)}
                </div>
                <p className="text-xs text-slate-500 leading-relaxed">
                  From {summary?.total_orders ?? 0} non-cancelled orders.
                  {Number(summary?.unpaid_amount) > 0 && (
                    <>
                      {' '}
                      Unpaid balance:{' '}
                      <strong className="text-amber-700 tabular-nums">
                        {formatCurrency(summary.unpaid_amount, currency)}
                      </strong>
                      .
                    </>
                  )}
                </p>
                {Number(summary?.cancelled_orders) > 0 && (
                  <p className="text-xs text-rose-600 tabular-nums">
                    {summary.cancelled_orders} cancelled order(s) excluded.
                  </p>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
