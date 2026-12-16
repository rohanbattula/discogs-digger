import { perfLabel } from '../client';

describe('perfLabel', () => {
  it('keeps the page number and drops the rest of the query', () => {
    expect(perfLabel('/users/x/inventory?status=For+Sale&per_page=100&page=3&sort=listed')).toBe('GET /users/x/inventory p3');
  });
  it('is just the path without a query', () => {
    expect(perfLabel('/releases/42')).toBe('GET /releases/42');
  });
});
