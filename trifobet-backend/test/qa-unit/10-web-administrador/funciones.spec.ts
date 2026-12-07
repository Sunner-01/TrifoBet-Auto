import { fmtBetId } from '../../../../TrifoBetAdmin/lib/apuestas-utils';
describe('Web administrador / identificación de apuestas', () => {
  test.each([
    [7, 'TRF-00000007'],
    ['23', 'TRF-00000023'],
    [123456789, 'TRF-123456789'],
  ])('[UNI-181] ID %s se presenta sin truncamiento', (id, expected) =>
    expect(fmtBetId(id)).toBe(expected),
  );
});
