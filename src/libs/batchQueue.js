import {
  DEFAULT_BATCH_INTERVAL,
  DEFAULT_BATCH_SIZE,
  DEFAULT_BATCH_LENGTH,
} from "../config";
import { insertByPriority, priorityRank } from "./translationPriority";

const abortError = () =>
  new DOMException("The operation was aborted.", "AbortError");
const destroyedError = () => new Error("Queue instance was destroyed.");

/** Batch requests while keeping each caller's cancellation independent. */
const BatchQueue = (
  taskFn,
  {
    batchInterval = DEFAULT_BATCH_INTERVAL,
    batchSize = DEFAULT_BATCH_SIZE,
    batchLength = DEFAULT_BATCH_LENGTH,
    batchConcurrency = 1,
  } = {}
) => {
  const queue = [];
  const shared = new Map();
  let firstViewportBatch = true;
  const activeBatches = new Set();
  const configuredConcurrency = Number(batchConcurrency);
  const concurrency =
    Number.isFinite(configuredConcurrency) && configuredConcurrency >= 1
      ? Math.floor(configuredConcurrency)
      : 1;
  let timer = null;
  let destroyed = false;

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const settleCaller = (task, caller, method, value) => {
    task.callers.delete(caller);
    if (caller.onAbort) {
      caller.signal.removeEventListener("abort", caller.onAbort);
    }
    if (!task.callers.size) {
      task.settled = true;
      if (task.args?.dedupeKey) shared.delete(task.args.dedupeKey);
    }
    caller[method](value);
  };

  const settle = (task, method, value) => {
    for (const caller of task.callers)
      settleCaller(task, caller, method, value);
  };

  const cancelTask = (task, caller) => {
    settleCaller(task, caller, "reject", abortError());
    if (!task.settled) return;

    if (task.batch) {
      // Never change dispatched indexes: other results still use those IDs.
      if (task.batch.tasks.every((item) => item.settled)) {
        task.batch.controller.abort();
      }
    } else {
      const index = queue.indexOf(task);
      if (index !== -1) queue.splice(index, 1);
      if (queue.length === 0) clearTimer();
    }
  };

  // Fill slots on either limit. A long paragraph can fill a batch well
  // before the item count is reached.
  const nextBatch = () => {
    const priority = queue[0]?.priority;
    const quickStart = firstViewportBatch && priority === "viewport";
    const maxCount =
      priority === "selection" || priority === "article"
        ? 1
        : quickStart
          ? Math.min(3, batchSize)
          : batchSize;
    const maxLength = quickStart ? Math.min(1600, batchLength) : batchLength;
    let length = 0;
    let count = 0;
    for (const task of queue) {
      if (priority && task.priority !== priority) break;
      const size = task.payload?.length || 0;
      if (count && length + size > maxLength) break;
      count++;
      length += size;
      if (count >= maxCount || length >= maxLength) break;
    }
    const full =
      count < queue.length || count >= maxCount || length >= maxLength;
    const delay =
      priority === "viewport"
        ? Math.min(quickStart ? 16 : 60, batchInterval)
        : batchInterval;
    return { count, full, delay };
  };

  const scheduleProcessing = (immediate = false) => {
    if (destroyed || activeBatches.size >= concurrency || !queue.length) return;
    const { full, delay } = nextBatch();
    if (full && immediate) {
      void processQueue();
    } else if (timer === null) {
      timer = setTimeout(processQueue, full ? 0 : delay);
    }
  };

  const processQueue = async () => {
    clearTimer();
    if (destroyed || queue.length === 0 || activeBatches.size >= concurrency)
      return;
    const { count } = nextBatch();
    if (queue[0].priority === "viewport") firstViewportBatch = false;
    const tasks = queue.splice(0, count);
    const batch = { tasks, controller: new AbortController() };
    activeBatches.add(batch);
    tasks.forEach((task) => {
      task.batch = batch;
      for (const caller of task.callers) caller.onQueueChange?.(false);
    });
    // A coalesced completion wakeup can leave several concurrency slots free.
    scheduleProcessing();

    try {
      const firstArgs = tasks[0].args;
      // Preserve the generic no-arguments API when nobody supplies a signal.
      const batchArgs =
        firstArgs || tasks.some((task) => task.args?.signal)
          ? { ...firstArgs, signal: batch.controller.signal }
          : firstArgs;
      const result = taskFn(
        tasks.map((task) => task.payload),
        batchArgs
      );

      if (result && typeof result[Symbol.asyncIterator] === "function") {
        for await (const item of result) {
          const task = tasks[item.id];
          if (!task || task.settled) continue;
          const isComplete = item.isComplete !== false;
          for (const caller of task.callers)
            caller.onStreamChunk?.({
              id: item.id,
              text: isComplete ? item.result : item.partialText,
              isComplete,
            });
          // A callback can synchronously cancel its own request.
          if (isComplete) settle(task, "resolve", item.result);
        }
        tasks.forEach((task, index) => {
          settle(
            task,
            "reject",
            new Error("No response for item at index " + index)
          );
        });
      } else {
        const responses = await result;
        if (!Array.isArray(responses)) {
          throw new Error("responses format error");
        }
        tasks.forEach((task, index) => {
          if (responses[index]) {
            settle(task, "resolve", responses[index]);
          } else {
            settle(
              task,
              "reject",
              new Error("No response for item at index " + index)
            );
          }
        });
      }
    } catch (error) {
      tasks.forEach((task) => settle(task, "reject", error));
    } finally {
      tasks.forEach((task) => {
        task.batch = null;
      });
      // Cancellation settles callers immediately, but only completion of the
      // task function/iterator releases this batch's concurrency slot.
      activeBatches.delete(batch);
      scheduleProcessing();
    }
  };

  const addTask = (payload, args) => {
    if (destroyed) return Promise.reject(destroyedError());
    if (args?.signal?.aborted) return Promise.reject(abortError());

    return new Promise((resolve, reject) => {
      const { signal, onStreamChunk, onQueueChange, priority, dedupeKey } =
        args || {};
      let task = dedupeKey && shared.get(dedupeKey);
      if (!task) {
        task = {
          payload,
          args,
          priority,
          callers: new Set(),
          settled: false,
          batch: null,
        };
        if (dedupeKey) shared.set(dedupeKey, task);
        if (priority === "viewport" && queue[0]?.priority !== priority)
          clearTimer();
        insertByPriority(queue, task);
      } else if (
        !task.batch &&
        priorityRank(priority) > priorityRank(task.priority)
      ) {
        // A selection can match a paragraph still waiting for prefetch.
        queue.splice(queue.indexOf(task), 1);
        task.priority = priority;
        task.args = args;
        clearTimer();
        insertByPriority(queue, task);
      }
      const caller = { resolve, reject, signal, onStreamChunk, onQueueChange };
      task.callers.add(caller);
      if (!task.batch) onQueueChange?.(true);
      if (signal) {
        caller.onAbort = () => cancelTask(task, caller);
        signal.addEventListener("abort", caller.onAbort, { once: true });
      }
      scheduleProcessing(true);
    });
  };

  const destroy = () => {
    destroyed = true;
    clearTimer();
    queue.splice(0).forEach((task) => settle(task, "reject", destroyedError()));
    for (const batch of activeBatches) {
      batch.tasks.forEach((task) => settle(task, "reject", destroyedError()));
      batch.controller.abort();
    }
  };

  return { addTask, destroy };
};

const queueMap = new Map();

/** Reuse a queue for a provider, language pair, and request configuration. */
export const getBatchQueue = (key, taskFn, options) => {
  if (queueMap.has(key)) return queueMap.get(key);
  const queue = BatchQueue(taskFn, options);
  queueMap.set(key, queue);
  return queue;
};

/** Cancel all outstanding work and allow subsequent calls to create new queues. */
export const clearAllBatchQueue = () => {
  const queues = [...queueMap.values()];
  queueMap.clear();
  queues.forEach((queue) => queue.destroy());
};
