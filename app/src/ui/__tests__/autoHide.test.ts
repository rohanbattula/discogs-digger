import { autoHide } from '../autoHide';

describe('autoHide', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('fires once after the delay', () => {
    const fn = jest.fn();
    autoHide(4000, fn);
    jest.advanceTimersByTime(3999);
    expect(fn).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('does not fire once cancelled', () => {
    const fn = jest.fn();
    autoHide(4000, fn)();
    jest.advanceTimersByTime(10_000);
    expect(fn).not.toHaveBeenCalled();
  });
});
