import { beforeEach, describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import RoleRoute from './RoleRoute';
import { ROLES } from '../constants/roles';

beforeEach(() => {
  const store = {};
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (key) => store[key] ?? null,
      setItem: (key, value) => {
        store[key] = String(value);
      },
      removeItem: (key) => {
        delete store[key];
      },
      clear: () => {
        Object.keys(store).forEach((key) => delete store[key]);
      },
    },
    configurable: true,
  });
});

describe('RoleRoute', () => {
  it('allows coordinators to access protected routes', () => {
    globalThis.localStorage.setItem('guc-session', JSON.stringify({ user: { role: ROLES.COORDINATOR } }));

    const markup = renderToString(
      <MemoryRouter initialEntries={['/students']}>
        <Routes>
          <Route element={<RoleRoute />}>
            <Route path="/students" element={<div>Students page</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    expect(markup).toContain('Students page');
  });
});
