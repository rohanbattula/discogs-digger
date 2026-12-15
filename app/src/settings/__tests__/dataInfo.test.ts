import { formatBytes, formatDumpDate, parseDumpDate } from '../dataInfo';

jest.mock('expo-file-system', () => ({ Directory: class {}, File: class {}, Paths: {} }));
jest.mock('../../sellers/SellersContext', () => ({ useData: () => ({}) }));

describe('formatBytes', () => {
  it('uses the largest sensible unit', () => {
    expect(formatBytes(0)).toBe('0 KB');
    expect(formatBytes(300)).toBe('1 KB');
    expect(formatBytes(340 * 1024)).toBe('340 KB');
    expect(formatBytes(1.2 * 1024 * 1024)).toBe('1.2 MB');
    expect(formatBytes(48 * 1024 * 1024)).toBe('48 MB');
  });
});

describe('dump date', () => {
  it('does not shift with the time zone', () => {
    expect(formatDumpDate('2026-12-01')).toBe('Dec 1, 2026');
  });
  it('reads the stored sync metadata', () => {
    expect(parseDumpDate('{"dumpDate":"2026-12-01","maxReleaseId":5}')).toBe('Dec 1, 2026');
    expect(parseDumpDate('nope')).toBeNull();
    expect(parseDumpDate(null)).toBeNull();
  });
});
