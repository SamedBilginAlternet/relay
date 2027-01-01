// The run records the same spend twice: once on each step, once in the total.
// Planning and summary calls are only in the total. Compare integer microdollars
// so floating point noise cannot invent a row for them.
import { agentLabel } from '../lib/agents';
import { formatTokens, formatUsd } from '../lib/format';
import type { Step } from '../types/api';
import type { RoleUsage } from '../types/panel';
import { Bars } from './PanelCharts';

const micros = (usd: number) => Math.round(usd * 1_000_000);

export function groupByRole(steps: Pick<Step, 'role' | 'tokens' | 'costUsd'>[]): RoleUsage[] {
  const groups = new Map<string | null, RoleUsage>();
  for (const step of steps) {
    const role = step.role || null;
    const row = groups.get(role) ?? { role, steps: 0, tokens: 0, costUsd: 0 };
    row.steps++;
    row.tokens += step.tokens;
    row.costUsd += step.costUsd;
    groups.set(role, row);
  }
  return Array.from(groups.values()).sort((a, b) => b.costUsd - a.costUsd);
}

type Props = { rows: RoleUsage[] | undefined; tokens: number; costUsd: number };

export function RoleCosts({ rows, tokens, costUsd }: Props) {
  if (!rows) return null; // A server without byRole cannot tell us what planning cost.
  const total = micros(costUsd);
  const remaining = total - rows.reduce((sum, row) => sum + micros(row.costUsd), 0);
  const remainingTokens = tokens - rows.reduce((sum, row) => sum + row.tokens, 0);
  const settled = remaining >= 0 && remainingTokens >= 0;

  function bar(key: string, label: string, count: number, value: number, steps?: number) {
    const prefix = steps === undefined ? '' : `${steps} adım · `;
    const share = settled && total > 0 ? ` · %${Math.round(value * 100 / total)}` : '';
    return {
      key, label, value, color: 'var(--chart-volume)',
      display: `${prefix}${formatTokens(count)} token · ${formatUsd(value / 1_000_000)}${share}`,
    };
  }

  const bars = rows.map(({ role, steps, tokens, costUsd }) =>
    bar('role:' + (role ?? ''), role ? agentLabel(role) : 'Rol belirtilmemiş', tokens, micros(costUsd), steps),
  );
  if (settled && (remaining || remainingTokens)) {
    bars.push(bar('run', 'Plan/özet', remainingTokens, remaining));
  }
  return (
    <div className="role-costs">
      {bars.length ? (
        <Bars rows={bars} caption="Doğrulayıcı kullanımı, kontrol ettiği adımın rolüne dahildir." />
      ) : (
        <p className="t-caption panel-note">Bu aralıkta kayıt yok.</p>
      )}
      {!settled && <p className="t-caption">Toplam ve adımlar henüz eşleşmedi. Paylar gösterilmiyor.</p>}
    </div>
  );
}
