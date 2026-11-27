import { cleanup, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { afterEach, expect, it } from 'vitest';
import LoadingState from './LoadingState';

afterEach(cleanup);

it('announces the loading label and hides its decoration from assistive technology', () => {
  render(<LoadingState label="Loading student records" />);

  expect(screen.getByRole('status')).toHaveTextContent('Loading student records');
  expect(document.querySelector('.site-loading-orbit')).toHaveAttribute('aria-hidden', 'true');
});
