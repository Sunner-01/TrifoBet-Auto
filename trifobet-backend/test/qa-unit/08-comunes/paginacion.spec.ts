import { PaginationUtil } from '../../../src/common/utils/pagination.util';
describe('Comunes / paginación', () => {
  test.each([
    [1, 20, 0],
    [2, 20, 20],
    [3, 10, 20],
  ])('[UNI-149] página %s de %s inicia en %s', (page, limit, offset) =>
    expect(PaginationUtil.getOffset(page, limit)).toBe(offset),
  );
  test.each([
    [0, 0],
    [20, 1],
    [21, 2],
    [40, 2],
  ])('[UNI-150] total %s se distribuye en %s páginas', (total, pages) =>
    expect(PaginationUtil.formatResponse([], total, 1, 20).totalPages).toBe(
      pages,
    ),
  );
  it('[UNI-151] datos nulos se normalizan a lista', () =>
    expect(PaginationUtil.formatResponse(null as any, 0, 1, 20).data).toEqual(
      [],
    ));
});
