import { useCallback, useEffect, useState } from 'react';
import {
  Download,
  Archive,
  Trash2,
  RefreshCw,
  AlertCircle,
  AlertTriangle,
  ShieldCheck,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  PageHeader,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  Button,
  Input,
  Label,
  Badge,
  EmptyState,
  Skeleton,
  Modal,
} from '../../components/ui';
import { AnalyticsCharts } from '../../components/analytics/AnalyticsCharts';
import {
  fetchShopAnalytics,
  fetchExportOrders,
  exportCompleteSalesCsv,
  exportIndividualOrdersCsv,
  exportProductSalesCsv,
  exportPaymentCollectionCsv,
  fetchArchiveSummary,
  runArchiveOldOrders,
  runPurgeArchivedOrders,
} from '../../lib/analytics';
import { resolveDateFilter } from '../../utils/dateRange';
import { useAuthStore } from '../../store/useAuthStore';
import { ARCHIVE_AFTER_DAYS, DATE_FILTERS } from '../../config/constants';
import { formatCurrency } from '../../utils/format';
import { cn } from '../../utils/cn';

const REPORT_TYPES = [
  { id: 'complete', label: 'Complete Sales CSV', fn: exportCompleteSalesCsv },
  { id: 'orders', label: 'Individual Orders CSV', fn: exportIndividualOrdersCsv },
  { id: 'products', label: 'Product Sales CSV', fn: exportProductSalesCsv },
  { id: 'payments', label: 'Payment Collection CSV', fn: exportPaymentCollectionCsv },
];

export default function AnalyticsPage() {
  const shopContext = useAuthStore((s) => s.shopContext);
  const isAdmin = useAuthStore((s) => s.isAdminRole());
  const shopId = shopContext?.shop_id;
  const currency = shopContext?.currency || 'INR';
  const timezone = shopContext?.timezone || 'Asia/Kolkata';

  const [dateFilter, setDateFilter] = useState('month');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [exportingId, setExportingId] = useState(null);

  // Retention / Archive state (owner/admin only)
  const [archiveInfo, setArchiveInfo] = useState(null);
  const [archiveBusy, setArchiveBusy] = useState(false);
  const [archiveModalOpen, setArchiveModalOpen] = useState(false);
  const [purgeModalOpen, setPurgeModalOpen] = useState(false);
  const [purgeConfirmText, setPurgeConfirmText] = useState('');

  const loadAnalytics = useCallback(async () => {
    if (!shopId) return;
    if (dateFilter === 'custom' && (!customStart || !customEnd)) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const { startDate, endDate } = resolveDateFilter(dateFilter, {
        timezone,
        customStart,
        customEnd,
      });
      const res = await fetchShopAnalytics({ shopId, startDate, endDate });
      setAnalytics(res);
    } catch (err) {
      setError(err.message || 'Could not load analytics.');
    } finally {
      setLoading(false);
    }
  }, [shopId, dateFilter, customStart, customEnd, timezone]);

  const loadArchive = useCallback(async () => {
    if (!shopId || !isAdmin) return;
    try {
      const info = await fetchArchiveSummary(shopId, ARCHIVE_AFTER_DAYS);
      setArchiveInfo(info);
    } catch {
      // Non-fatal on initial load
    }
  }, [shopId, isAdmin]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  useEffect(() => {
    loadArchive();
  }, [loadArchive]);

  const handleExportCsv = async (report) => {
    if (!shopId || exportingId) return;
    setExportingId(report.id);
    try {
      const { startDate, endDate } = resolveDateFilter(dateFilter, {
        timezone,
        customStart,
        customEnd,
      });
      const orders = await fetchExportOrders({
        shopId,
        startDate,
        endDate,
        includeArchived: false,
      });
      if (orders.length === 0) {
        toast('No orders found in the selected range to export.');
        return;
      }
      const label =
        startDate && endDate ? `${startDate}_to_${endDate}` : dateFilter;
      const count = report.fn(orders, label);
      toast.success(`Exported ${count} row(s)`);
    } catch (err) {
      toast.error(err.message || 'CSV export failed.');
    } finally {
      setExportingId(null);
    }
  };

  const handleExportArchivedCsv = async () => {
    if (!shopId || !isAdmin || archiveBusy) return;
    setArchiveBusy(true);
    try {
      const orders = await fetchExportOrders({
        shopId,
        onlyArchived: true,
      });
      if (orders.length === 0) {
        toast('No archived orders to export.');
        return;
      }
      exportCompleteSalesCsv(orders, 'archived');
      toast.success(`Exported archived orders (${orders.length})`);
    } catch (err) {
      toast.error(err.message || 'Export failed.');
    } finally {
      setArchiveBusy(false);
    }
  };

  const handleArchiveOrders = async () => {
    if (!shopId || !isAdmin || archiveBusy) return;
    setArchiveBusy(true);
    try {
      const res = await runArchiveOldOrders(shopId, ARCHIVE_AFTER_DAYS);
      toast.success(`Archived ${res?.archived_count ?? 0} order(s).`);
      setArchiveModalOpen(false);
      await Promise.all([loadArchive(), loadAnalytics()]);
    } catch (err) {
      toast.error(err.message || 'Could not archive orders.');
    } finally {
      setArchiveBusy(false);
    }
  };

  const handlePurgeArchived = async () => {
    if (!shopId || !isAdmin || archiveBusy) return;
    if (purgeConfirmText.trim() !== 'DELETE ARCHIVED') {
      toast.error('Type DELETE ARCHIVED exactly to confirm.');
      return;
    }
    setArchiveBusy(true);
    try {
      const res = await runPurgeArchivedOrders(shopId, purgeConfirmText.trim());
      toast.success(`Permanently purged ${res?.purged_count ?? 0} archived order(s).`);
      setPurgeConfirmText('');
      setPurgeModalOpen(false);
      await loadArchive();
    } catch (err) {
      toast.error(err.message || 'Could not purge archived orders.');
    } finally {
      setArchiveBusy(false);
    }
  };

  const summary = analytics?.summary;
  const showCostProfit = Boolean(analytics?.includes_cost_profit && isAdmin);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Sales & Profit Analytics"
        description="Database-aggregated revenue, cost, profit, CSV exports, and retention archive."
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={loadAnalytics}
            disabled={loading}
          >
            <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
            Refresh
          </Button>
        }
      />

      {/* Date Filter Bar */}
      <div className="space-y-3">
        <div
          className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-4 px-4 sm:mx-0 sm:px-0"
          role="tablist"
          aria-label="Analytics date filter"
        >
          {DATE_FILTERS.map((filter) => (
            <button
              key={filter.id}
              type="button"
              role="tab"
              aria-selected={dateFilter === filter.id}
              onClick={() => setDateFilter(filter.id)}
              className={cn(
                'h-9 px-3.5 rounded-lg text-sm font-medium whitespace-nowrap border transition-colors shrink-0',
                dateFilter === filter.id
                  ? 'bg-brand-700 text-white border-brand-700'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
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
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[1, 2, 3, 4].map((n) => (
              <Skeleton key={n} className="h-24 w-full rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-72 w-full rounded-xl" />
        </div>
      ) : error ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={AlertCircle}
              title="Could not load analytics"
              description={error}
              action={
                <Button variant="secondary" size="sm" onClick={loadAnalytics}>
                  Try Again
                </Button>
              }
            />
          </CardContent>
        </Card>
      ) : summary ? (
        <>
          {/* Summary Grid */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Card>
              <CardContent className="p-4">
                <div className="text-xs text-slate-500">Gross Revenue</div>
                <div className="text-xl font-semibold text-slate-900 tabular-nums mt-1">
                  {formatCurrency(summary.gross_revenue, currency)}
                </div>
              </CardContent>
            </Card>
            {showCostProfit && (
              <>
                <Card>
                  <CardContent className="p-4">
                    <div className="text-xs text-slate-500">Total Cost</div>
                    <div className="text-xl font-semibold text-slate-700 tabular-nums mt-1">
                      {formatCurrency(summary.total_cost, currency)}
                    </div>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4">
                    <div className="text-xs text-slate-500">Net Gross Profit</div>
                    <div
                      className={cn(
                        'text-xl font-semibold tabular-nums mt-1',
                        Number(summary.net_profit) < 0
                          ? 'text-rose-700'
                          : 'text-emerald-700'
                      )}
                    >
                      {formatCurrency(summary.net_profit, currency)}
                    </div>
                  </CardContent>
                </Card>
              </>
            )}
            <Card>
              <CardContent className="p-4">
                <div className="text-xs text-slate-500">Orders / Avg Bill</div>
                <div className="text-xl font-semibold text-slate-900 tabular-nums mt-1">
                  {summary.total_orders}{' '}
                  <span className="text-sm font-medium text-slate-500">
                    ({formatCurrency(summary.average_order_value, currency)})
                  </span>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-xs text-slate-500">Cash Sales</div>
                <div className="text-xl font-semibold text-slate-900 tabular-nums mt-1">
                  {formatCurrency(summary.cash_sales, currency)}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-xs text-slate-500">UPI / QR Sales</div>
                <div className="text-xl font-semibold text-slate-900 tabular-nums mt-1">
                  {formatCurrency(summary.upi_sales, currency)}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-xs text-slate-500">Unpaid Total</div>
                <div className="text-xl font-semibold text-amber-700 tabular-nums mt-1">
                  {formatCurrency(summary.unpaid_amount, currency)}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-xs text-slate-500">Cancelled Orders</div>
                <div className="text-xl font-semibold text-rose-700 tabular-nums mt-1">
                  {summary.cancelled_orders}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Charts */}
          <AnalyticsCharts
            dailySeries={analytics?.daily_series || []}
            categorySales={analytics?.category_sales || []}
            currency={currency}
            showCostProfit={showCostProfit}
          />

          {/* Top Products Table */}
          <Card>
            <CardHeader>
              <CardTitle>Top-Selling Products</CardTitle>
              <CardDescription>
                Calculated from immutable historical order_items snapshots.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {(analytics?.top_products || []).length === 0 ? (
                <p className="text-sm text-slate-500 py-4 text-center">
                  No product sales recorded in this date range.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm border-collapse">
                    <thead>
                      <tr className="border-b border-slate-100 text-xs text-slate-500 text-left">
                        <th className="py-2 pr-3 font-medium">Product</th>
                        <th className="py-2 px-3 font-medium text-right">Qty Sold</th>
                        <th className="py-2 px-3 font-medium text-right">Revenue</th>
                        {showCostProfit && (
                          <>
                            <th className="py-2 px-3 font-medium text-right">Cost</th>
                            <th className="py-2 pl-3 font-medium text-right">Profit</th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {analytics.top_products.map((p) => (
                        <tr key={p.item_name}>
                          <td className="py-2.5 pr-3 font-medium text-slate-900">
                            {p.item_name}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-slate-700">
                            {p.quantity_sold}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums font-medium text-slate-900">
                            {formatCurrency(p.revenue, currency)}
                          </td>
                          {showCostProfit && (
                            <>
                              <td className="py-2.5 px-3 text-right tabular-nums text-slate-600">
                                {formatCurrency(p.cost, currency)}
                              </td>
                              <td className="py-2.5 pl-3 text-right tabular-nums font-medium text-emerald-700">
                                {formatCurrency(p.profit, currency)}
                              </td>
                            </>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      ) : null}

      {/* CSV Exports */}
      <Card>
        <CardHeader>
          <CardTitle>CSV Exports</CardTitle>
          <CardDescription>
            Downloads directly using native Blob API for the selected date filter
            (formula-injection safe).
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!isAdmin && (
            <div className="mb-3 rounded-lg bg-slate-100 border border-slate-200 p-3 text-xs text-slate-600 flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              Cost &amp; profit CSV exports require owner or admin permissions.
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {REPORT_TYPES.map((report) => (
              <Button
                key={report.id}
                variant="secondary"
                size="sm"
                fullWidth
                disabled={!isAdmin || Boolean(exportingId)}
                loading={exportingId === report.id}
                onClick={() => handleExportCsv(report)}
              >
                <Download className="h-4 w-4" />
                {report.label}
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Historical Data Management (30-day Retention) */}
      {isAdmin && (
        <Card>
          <CardHeader>
            <div className="flex items-start justify-between gap-2">
              <div>
                <CardTitle>Historical Data Retention ({ARCHIVE_AFTER_DAYS}+ Days)</CardTitle>
                <CardDescription>
                  Archive completed/cancelled orders older than {ARCHIVE_AFTER_DAYS}{' '}
                  days. Export first before archiving or permanently purging.
                  Inventory and settings are never affected.
                </CardDescription>
              </div>
              <Badge tone="neutral">Admin Only</Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <div className="text-xs text-slate-500">
                  Eligible to Archive ({ARCHIVE_AFTER_DAYS}d+)
                </div>
                <div className="text-2xl font-semibold text-slate-900 tabular-nums mt-0.5">
                  {archiveInfo?.eligible_count ?? '—'}
                </div>
                {archiveInfo?.eligible_oldest_date && (
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Oldest: {archiveInfo.eligible_oldest_date}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <div className="text-xs text-slate-500">Currently Archived</div>
                <div className="text-2xl font-semibold text-slate-900 tabular-nums mt-0.5">
                  {archiveInfo?.archived_count ?? '—'}
                </div>
                {archiveInfo?.archived_oldest_date && (
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Oldest: {archiveInfo.archived_oldest_date}
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={archiveBusy || !(archiveInfo?.archived_count > 0)}
                onClick={handleExportArchivedCsv}
              >
                <Download className="h-4 w-4" />
                Export Archived CSV
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={archiveBusy || !(archiveInfo?.eligible_count > 0)}
                onClick={() => setArchiveModalOpen(true)}
              >
                <Archive className="h-4 w-4" />
                Archive {ARCHIVE_AFTER_DAYS}d+ Orders
              </Button>
              <Button
                variant="danger"
                size="sm"
                disabled={archiveBusy || !(archiveInfo?.archived_count > 0)}
                onClick={() => {
                  setPurgeConfirmText('');
                  setPurgeModalOpen(true);
                }}
              >
                <Trash2 className="h-4 w-4" />
                Purge Archived
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Confirm Archive Modal */}
      <Modal
        open={archiveModalOpen}
        onClose={() => !archiveBusy && setArchiveModalOpen(false)}
        title={`Archive Orders Older Than ${ARCHIVE_AFTER_DAYS} Days?`}
        description="Make sure you have exported a CSV backup first."
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              size="sm"
              disabled={archiveBusy}
              onClick={() => setArchiveModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={archiveBusy}
              onClick={handleArchiveOrders}
            >
              Confirm Archive
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600 leading-relaxed">
          {archiveInfo?.eligible_count ?? 0} completed or cancelled order(s) will be
          moved out of active dashboards and queues into the archive. Inventory and
          settings stay untouched.
        </p>
      </Modal>

      {/* Confirm Permanent Purge Modal */}
      <Modal
        open={purgeModalOpen}
        onClose={() => !archiveBusy && setPurgeModalOpen(false)}
        title="Permanently Purge Archived Orders?"
        description="This action cannot be undone."
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              size="sm"
              disabled={archiveBusy}
              onClick={() => setPurgeModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={archiveBusy}
              disabled={purgeConfirmText.trim() !== 'DELETE ARCHIVED'}
              onClick={handlePurgeArchived}
            >
              Permanently Delete
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 flex items-start gap-2 text-xs text-rose-800">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              {archiveInfo?.archived_count ?? 0} archived order(s) and their line-item
              snapshots will be permanently deleted to free database storage.
              Export Archived CSV first!
            </span>
          </div>
          <div>
            <Label htmlFor="purge-confirm">
              Type <code className="bg-slate-100 px-1 rounded">DELETE ARCHIVED</code> to confirm
            </Label>
            <Input
              id="purge-confirm"
              value={purgeConfirmText}
              onChange={(e) => setPurgeConfirmText(e.target.value)}
              placeholder="DELETE ARCHIVED"
              disabled={archiveBusy}
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
