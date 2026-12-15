jest.mock("../config", () => ({
  DEFAULT_FETCH_INTERVAL: 0,
  DEFAULT_FETCH_LIMIT: 1,
}));

jest.mock("./log", () => ({ kissLog: jest.fn() }));

const flushPromises = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

describe("TaskPool", () => {
  let pool;

  beforeEach(() => {
    jest.resetModules();
    jest.useFakeTimers();
    pool = require("./pool").getFetchPool(0, 1);
  });

  afterEach(() => {
    require("./pool").clearFetchPool();
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  test.each([
    ["getFetchPool", undefined],
    ["updateFetchPool", undefined],
    ["getFetchPool", "page"],
    ["updateFetchPool", "page"],
  ])(
    "%s releases a queued request when the interval changes to zero (key %s)",
    async (method, key) => {
      const pools = require("./pool");
      const pool = pools.getFetchPool(500, 1, key);
      const first = pool.push(Date.now);
      jest.advanceTimersByTime(0);
      const started = await first;

      const task = jest.fn(Date.now);
      const next = pool.push(task);
      jest.advanceTimersByTime(100);
      expect(task).not.toHaveBeenCalled();

      pools[method](0, 1, key);
      jest.runOnlyPendingTimers();
      await expect(next).resolves.toBe(started + 100);
    }
  );

  test("a quick lookup cannot increase another API's limit or reset its interval", async () => {
    const { getFetchPool } = require("./pool");
    const page = getFetchPool(500, 1, "page");
    let finish;
    const first = page.push(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );
    const task = jest.fn(Date.now);
    const second = page.push(task);
    const started = Date.now();
    jest.advanceTimersByTime(0);

    const lookup = getFetchPool(0, 4, "dictionary").push(
      Date.now,
      null,
      "selection"
    );
    jest.advanceTimersByTime(100);
    await expect(lookup).resolves.toBe(started);
    expect(task).not.toHaveBeenCalled();

    finish();
    await first;
    jest.runOnlyPendingTimers();
    await expect(second).resolves.toBe(started + 500);
  });

  test("clears pending requests for every API and the default pool", async () => {
    const { getFetchPool, clearFetchPool } = require("./pool");
    const task = jest.fn();
    const pending = [
      pool,
      getFetchPool(0, 1, "page"),
      getFetchPool(0, 4, "dictionary"),
    ].map((current) =>
      expect(current.push(task)).rejects.toMatchObject({ name: "AbortError" })
    );
    clearFetchPool();
    jest.runOnlyPendingTimers();
    await Promise.all(pending);
    expect(task).not.toHaveBeenCalled();
  });

  test("clears queued tasks with AbortError without starting them", async () => {
    const task = jest.fn();
    const pending = [pool.push(task), pool.push(task)];
    const expectations = pending.map((result) =>
      expect(result).rejects.toMatchObject({ name: "AbortError" })
    );

    pool.clear();
    await Promise.all(expectations);
    jest.runOnlyPendingTimers();
    expect(task).not.toHaveBeenCalled();

    const next = pool.push(() => "next result");
    jest.runOnlyPendingTimers();
    await expect(next).resolves.toBe("next result");
  });

  test("rejects AbortError without retrying and releases the slot", async () => {
    const error = new DOMException("Cancelled", "AbortError");
    const task = jest.fn().mockRejectedValue(error);
    const nextTask = jest.fn().mockResolvedValue("next result");
    const cancelled = pool.push(task);
    const cancelledExpectation = expect(cancelled).rejects.toBe(error);
    const next = pool.push(nextTask);

    jest.runOnlyPendingTimers();
    await flushPromises();
    await cancelledExpectation;
    jest.runOnlyPendingTimers();
    await flushPromises();
    await expect(next).resolves.toBe("next result");

    jest.advanceTimersByTime(5000);
    await flushPromises();
    expect(task).toHaveBeenCalledTimes(1);
    expect(nextTask).toHaveBeenCalledTimes(1);
  });

  test("continues retrying ordinary failures", async () => {
    const task = jest
      .fn()
      .mockRejectedValueOnce(new Error("Temporary failure"))
      .mockResolvedValue("recovered");
    const result = pool.push(task);

    jest.runOnlyPendingTimers();
    await flushPromises();
    expect(task).toHaveBeenCalledTimes(1);
    jest.runOnlyPendingTimers();
    await flushPromises();
    jest.runOnlyPendingTimers();
    await flushPromises();

    await expect(result).resolves.toBe("recovered");
    expect(task).toHaveBeenCalledTimes(2);
  });
});
