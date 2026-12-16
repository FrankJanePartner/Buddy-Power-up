import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Info, TrendingUp } from 'lucide-react';
import {
  computeProjections,
  computeStandings,
  computeStreamProfitability,
  formatMoney,
} from '../shared/finance.ts';
import type { WorkspacePayload } from '../shared/types.ts';
import { Card } from './ui.tsx';

const PIE_COLORS = ['#FF6B1A', '#10B981', '#E2E8F0', '#F59E0B', '#64748B', '#38BDF8'];

export const AnalyticsView: React.FC<{ workspace: WorkspacePayload }> = ({ workspace }) => {
  const { standings, combinedEligibleNetNgnMinor } = useMemo(
    () =>
      computeStandings({
        participants: workspace.participants,
        incomes: workspace.incomes,
        streams: workspace.streams,
        quests: workspace.quests,
        agreement: workspace.agreement,
      }),
    [workspace]
  );

  const myStanding = standings.find((s) => s.userId === workspace.currentUser.id) ?? standings[0];
  const myProj = computeProjections({
    currentNetNgnMinor: myStanding?.eligibleNetNgnMinor ?? 0,
    annualTargetMinor: workspace.agreement.annualTargetMinor,
  });
  const combinedProj = computeProjections({
    currentNetNgnMinor: combinedEligibleNetNgnMinor,
    annualTargetMinor: workspace.agreement.annualTargetMinor * Math.max(1, workspace.participants.length),
  });

  // Monthly Gross vs Net Chart (Jan-Dec 2027)
  const monthlyData = useMemo(() => {
    const months = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];
    const labels = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return months.map((m, idx) => {
      const prefix = `2027-${m}`;
      const rows = workspace.incomes.filter(
        (i) =>
          !i.isDeleted &&
          i.isEligible &&
          i.verificationStatus !== 'disputed' &&
          i.dateReceived.startsWith(prefix)
      );
      const gross = rows.reduce((a, b) => a + b.grossNgnMinor, 0);
      const net = rows.reduce((a, b) => a + b.netNgnMinor, 0);
      return {
        month: labels[idx],
        gross: Math.round(gross / 100),
        net: Math.round(net / 100),
      };
    });
  }, [workspace.incomes]);

  // Category Breakdown
  const categoryData = useMemo(() => {
    const map: Record<string, number> = {};
    for (const i of workspace.incomes) {
      if (!i.isDeleted && i.isEligible && i.verificationStatus !== 'disputed') {
        map[i.categoryName] = (map[i.categoryName] ?? 0) + i.netNgnMinor;
      }
    }
    return Object.entries(map)
      .map(([name, minor]) => ({ name, value: Math.round(minor / 100), minor }))
      .sort((a, b) => b.minor - a.minor);
  }, [workspace.incomes]);

  const streamStats = useMemo(
    () =>
      computeStreamProfitability(workspace.streams, workspace.incomes).sort(
        (a, b) => b.netNgnMinor - a.netNgnMinor
      ),
    [workspace.streams, workspace.incomes]
  );

  // Actionable Insights from actual recorded data
  const insights = useMemo(() => {
    const list: string[] = [];
    if (categoryData.length > 0) {
      list.push(
        `Top category overall: ${categoryData[0].name} (${formatMoney(categoryData[0].minor, 'NGN')}).`
      );
    }
    if (streamStats.length > 0 && streamStats[0].netNgnMinor > 0) {
      const bestHourly = [...streamStats].sort((a, b) => b.ngnPerHourMinor - a.ngnPerHourMinor)[0];
      list.push(
        `Highest hourly ROI stream: ${bestHourly.stream.name} at ${formatMoney(bestHourly.ngnPerHourMinor, 'NGN')}/hr.`
      );
    }
    if (myProj.remainingToTargetMinor > 0) {
      list.push(
        `Required pace to hit your annual target: ${formatMoney(myProj.requiredWeeklyPaceMinor, 'NGN')}/week over ${myProj.remainingWeeks} remaining week(s).`
      );
    } else {
      list.push('You have reached or exceeded your agreed annual 2027 income target.');
    }
    return list;
  }, [categoryData, streamStats, myProj]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Analytics & Financial Intelligence
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Gross vs net efficiency, category distribution, stream ROI, and year-end pace estimates
          </p>
        </div>
      </div>

      {/* KPI Metrics & Projections */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card className="p-5 space-y-1.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Your Avg Weekly Net</div>
          <div className="font-mono text-2xl font-bold text-slate-900 dark:text-white">
            {formatMoney(myProj.avgWeeklyMinor, 'NGN')}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Across {myProj.elapsedWeeks} elapsed week(s)
          </div>
        </Card>

        <Card className="p-5 space-y-1.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Required Weekly Pace</div>
          <div className="font-mono text-2xl font-bold text-[#FF6B1A]">
            {formatMoney(myProj.requiredWeeklyPaceMinor, 'NGN')}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Needed to reach {formatMoney(workspace.agreement.annualTargetMinor, 'NGN', true)}
          </div>
        </Card>

        <Card className="p-5 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Est. Year-End (Individual)</span>
            <span className="font-mono">Estimate</span>
          </div>
          <div className="font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {formatMoney(myProj.estimatedYearEndMinor, 'NGN', true)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Projection based on recorded run-rate; not guaranteed
          </div>
        </Card>

        <Card className="p-5 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Est. Year-End (Combined Duo)</span>
            <span className="font-mono">Estimate</span>
          </div>
          <div className="font-mono text-2xl font-bold text-slate-900 dark:text-white">
            {formatMoney(combinedProj.estimatedYearEndMinor, 'NGN', true)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Combined estimate only; actuals depend on execution
          </div>
        </Card>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-7 p-6 space-y-4">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Monthly Gross vs Net Income (2027)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Combined realized eligible earnings before and after direct earning expenses
            </p>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#94A3B8' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `₦${Number(v).toLocaleString()}`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#13161C',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#F8FAFC',
                  }}
                  formatter={(value: unknown, name: unknown) => [
                    `₦${Number(value ?? 0).toLocaleString()}`,
                    String(name),
                  ]}
                />
                <Bar dataKey="gross" name="Gross NGN" fill="#64748B" radius={[4, 4, 0, 0]} />
                <Bar dataKey="net" name="Net NGN" fill="#10B981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="lg:col-span-5 p-6 space-y-4">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Category Distribution
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Share of eligible net NGN across income categories
            </p>
          </div>

          {categoryData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
              Log eligible income entries to view category breakdown.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categoryData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={80}
                      paddingAngle={2}
                    >
                      {categoryData.map((_entry, index) => (
                        <Cell key={index} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#13161C',
                        border: '1px solid rgba(255,255,255,0.12)',
                        borderRadius: '8px',
                        fontSize: '12px',
                        color: '#F8FAFC',
                      }}
                      formatter={(value: unknown) => `₦${Number(value ?? 0).toLocaleString()}`}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2 text-xs">
                {categoryData.slice(0, 6).map((c, idx) => (
                  <div key={c.name} className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 truncate text-slate-700 dark:text-slate-300">
                      <span
                        className="h-2.5 w-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                      />
                      <span className="truncate">{c.name}</span>
                    </span>
                    <span className="font-mono text-slate-900 dark:text-white shrink-0">
                      {formatMoney(c.minor, 'NGN', true)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* Insights & Stream Profitability */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-6 space-y-3">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-[#FF6B1A]" />
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Data-Driven Insights
            </h2>
          </div>
          <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
            {insights.map((line, i) => (
              <li key={i} className="flex items-start gap-2">
                <Info className="h-4 w-4 text-emerald-500 mt-0.5 shrink-0" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="p-6 space-y-3">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Stream Profitability Ranking
          </h2>
          {streamStats.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Create income streams to compare return on time invested.
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-white/10 text-xs">
              {streamStats.slice(0, 5).map((st) => (
                <div key={st.stream.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {st.stream.name}
                    </div>
                    <div className="text-slate-500 dark:text-slate-400">
                      {st.stream.hoursInvested}h · {formatMoney(st.ngnPerHourMinor, 'NGN')}/hr
                    </div>
                  </div>
                  <div className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                    {formatMoney(st.netNgnMinor, 'NGN')}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
};
