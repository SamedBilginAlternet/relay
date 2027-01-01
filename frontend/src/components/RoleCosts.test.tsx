// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { RoleCosts, groupByRole } from './RoleCosts';

afterEach(cleanup);

it('keeps verifier spend on the step, and the remainder outside the roles', () => {
  const rows = groupByRole([
    { role: 'jira-agent', tokens: 10, costUsd: 0.001 },
    { role: 'future-role', tokens: 8, costUsd: 0.001 },
    { role: 'jira-agent', tokens: 4, costUsd: 0.0003 },
  ]);
  expect(rows).toHaveLength(2);
  render(<RoleCosts rows={rows} tokens={30} costUsd={0.0031} />);
  expect(screen.getByRole('img', { name: /Jira Uzmanı: 2 adım · 14 token .*%42/ })).toBeTruthy();
  expect(screen.getByRole('img', { name: /future-role: 1 adım · 8 token/ })).toBeTruthy();
  expect(screen.getByRole('img', { name: /Plan\/özet: 8 token .*0\.0008/ })).toBeTruthy();
  expect(screen.getByText(/Doğrulayıcı/)).toBeTruthy();
});

it('shows neither phantom planning costs nor a percentage when the total is zero', () => {
  const rows = groupByRole([{ role: 'a', tokens: 1, costUsd: 0 }]);
  render(<RoleCosts rows={rows} tokens={1} costUsd={0} />);
  expect(screen.getAllByRole('img')).toHaveLength(1);
  expect(screen.queryByText(/%|NaN|Infinity/)).toBeNull();
});

it('distinguishes an empty window, planning alone, and an earlier API', () => {
  const view = render(<RoleCosts rows={[]} tokens={0} costUsd={0} />);
  expect(screen.getByText('Bu aralıkta kayıt yok.')).toBeTruthy();
  view.rerender(<RoleCosts rows={[]} tokens={11} costUsd={0.002} />);
  expect(screen.getByRole('img', { name: /Plan\/özet: 11 token/ })).toBeTruthy();
  view.rerender(<RoleCosts rows={undefined} tokens={11} costUsd={0.002} />);
  expect(screen.queryByRole('img')).toBeNull();
});

it('does not distribute a negative remainder when totals have not caught up', () => {
  const rows = [{ role: null, steps: 1, tokens: 12, costUsd: 0.005 }];
  render(<RoleCosts rows={rows} tokens={10} costUsd={0.003} />);
  expect(screen.getByRole('img', { name: /Rol belirtilmemiş/ })).toBeTruthy();
  expect(screen.getByText(/henüz eşleşmedi/)).toBeTruthy();
  expect(screen.queryByText(/%|Plan\/özet/)).toBeNull();
});
