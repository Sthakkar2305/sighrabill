import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { Card, CardHeader, CardTitle, CardContent, EmptyState } from '../ui';
import { BarChart3 } from 'lucide-react';
import { formatCurrency } from '../../utils/format';

export function AnalyticsCharts({
  dailySeries = [],
  categorySales = [],
  currency = 'INR',
  showCostProfit = false,
}) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <Card>
        <CardHeader>
          <CardTitle>
            {showCostProfit ? 'Daily Revenue vs Profit' : 'Daily Revenue'}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {dailySeries.length === 0 ? (
            <EmptyState
              icon={BarChart3}
              title="No sales data in this range"
              description="Orders placed during the selected date range will appear here."
              className="py-10"
            />
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={dailySeries}
                  margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    tickFormatter={(val) => String(val).slice(5)}
                  />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip
                    formatter={(val, name) => [
                      formatCurrency(val, currency),
                      name === 'revenue' ? 'Revenue' : 'Net Profit',
                    ]}
                    contentStyle={{
                      borderRadius: '10px',
                      borderColor: '#E2E8F0',
                      fontSize: '12px',
                    }}
                  />
                  <Bar
                    dataKey="revenue"
                    name="revenue"
                    fill="#0F766E"
                    radius={[4, 4, 0, 0]}
                  />
                  {showCostProfit && (
                    <Bar
                      dataKey="profit"
                      name="profit"
                      fill="#10B981"
                      radius={[4, 4, 0, 0]}
                    />
                  )}
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Category-Wise Sales</CardTitle>
        </CardHeader>
        <CardContent>
          {categorySales.length === 0 ? (
            <EmptyState
              icon={BarChart3}
              title="No category sales yet"
              description="Category revenue breakdown updates automatically from real orders."
              className="py-10"
            />
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={categorySales}
                  margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis
                    dataKey="category_name"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                  />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip
                    formatter={(val) => [formatCurrency(val, currency), 'Revenue']}
                    contentStyle={{
                      borderRadius: '10px',
                      borderColor: '#E2E8F0',
                      fontSize: '12px',
                    }}
                  />
                  <Bar
                    dataKey="revenue"
                    fill="#0F172A"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
